import { DatabaseRateLimitStore } from '../services/rateLimitStore';
import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import { Router } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { and, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import { config } from "../config";
import { db } from "../db";
import { activationGrants, auditLogs, authSessions, otpSessions, students, teachers, users } from "../db/schema";
import { requireAuthentication } from "../middleware/auth";
import { createOtpService } from "../services/otpService";
import { createAccessToken, createOpaqueToken, hashOpaqueToken, type AppRole } from "../services/tokenService";
import { logger } from "../utils/logger";

const otpService = createOtpService();
const otpExpiryMs = 10 * 60 * 1000;
const grantExpiryMs = 10 * 60 * 1000;
const refreshExpiryMs = 30 * 24 * 60 * 60 * 1000;

interface Identity {
  userId: string;
  role: AppRole;
  institutionId: string;
  name: string;
  contactEmail: string | null;
  accountStatus: string;
  collegeId: string | null;
  isActive: boolean;
}

function validRole(value: string): value is AppRole {
  return value === "STUDENT" || value === "TEACHER" || value === "ADMIN";
}

async function audit(action: string, details: string, collegeId?: string | null): Promise<void> {
  await db.insert(auditLogs).values({ id: randomUUID(), action, details, collegeId: collegeId ?? null });
}

async function resolveIdentity(
  institutionId: string,
  options: { persist?: boolean } = {}
): Promise<Identity | null> {
  const cleanId = institutionId.trim().toLowerCase();
  const directUser = await db.select().from(users).where(
    or(
      sql`lower(${users.institutionId}) = ${cleanId}`,
      sql`lower(${users.contactEmail}) = ${cleanId}`
    )
  ).get();

  if (directUser) {
    if (!validRole(directUser.role)) return null;
    let realName = directUser.institutionId ?? "";
    let profileActive = true;
    if (directUser.role === "STUDENT") {
      const student = await db.select().from(students).where(
        or(
          sql`lower(${students.studentId}) = ${cleanId}`,
          eq(students.userId, directUser.id)
        )
      ).get();
      if (student && !student.isActive) profileActive = false;
      if (student?.fullName) realName = student.fullName;
    } else if (directUser.role === "TEACHER") {
      const teacher = await db.select().from(teachers).where(
        or(
          sql`lower(${teachers.employeeId}) = ${cleanId}`,
          eq(teachers.userId, directUser.id)
        )
      ).get();
      if (teacher && !teacher.isActive) profileActive = false;
      if (teacher?.fullName) realName = teacher.fullName;
    }
    return {
      userId: directUser.id,
      role: directUser.role,
      institutionId: directUser.institutionId ?? institutionId,
      name: realName,
      contactEmail: directUser.contactEmail,
      accountStatus: directUser.accountStatus,
      collegeId: directUser.collegeId,
      isActive: directUser.isActive && profileActive,
    };
  }

  const student = await db.select().from(students).where(
    or(
      sql`lower(${students.studentId}) = ${cleanId}`,
      sql`lower(${students.contactEmail}) = ${cleanId}`
    )
  ).get();
  if (student) return resolveProfileIdentity(student, "STUDENT", student.studentId, options.persist ?? false);

  const teacher = await db.select().from(teachers).where(
    or(
      sql`lower(${teachers.employeeId}) = ${cleanId}`,
      sql`lower(${teachers.contactEmail}) = ${cleanId}`
    )
  ).get();
  if (teacher) return resolveProfileIdentity(teacher, "TEACHER", teacher.employeeId, options.persist ?? false);

  return null;
}

async function resolveProfileIdentity(
  profile: { userId: string | null; fullName: string; contactEmail: string; isActive: boolean },
  role: Extract<AppRole, "STUDENT" | "TEACHER">,
  institutionId: string,
  persist: boolean,
): Promise<Identity | null> {
  let user = profile.userId
    ? await db.select().from(users).where(eq(users.id, profile.userId)).get()
    : undefined;

  if (!user && !persist) {
    return {
      userId: "",
      role,
      institutionId,
      name: profile.fullName,
      contactEmail: profile.contactEmail,
      accountStatus: "PRE_PROVISIONED",
      collegeId: null,
      isActive: profile.isActive,
    };
  }

  if (!user && persist) {
    const userId = randomUUID();
    await db.transaction(async (tx) => {
      await tx.insert(users).values({
        id: userId,
        role,
        institutionId,
        contactEmail: profile.contactEmail,
        accountStatus: "PRE_PROVISIONED",
        isActive: profile.isActive,
      });
      if (role === "STUDENT") {
        await tx.update(students).set({ userId }).where(eq(students.studentId, institutionId));
      } else {
        await tx.update(teachers).set({ userId }).where(eq(teachers.employeeId, institutionId));
      }
    });
    user = await db.select().from(users).where(eq(users.id, userId)).get();
  }
  if (!user) return null;
  return {
    userId: user.id,
    role,
    institutionId,
    name: profile.fullName,
    contactEmail: profile.contactEmail,
    accountStatus: user.accountStatus,
    collegeId: user.collegeId,
    isActive: profile.isActive && user.isActive,
  };
}

function publicUser(identity: Identity) {
  return { id: identity.userId, institutionId: identity.institutionId, name: identity.name, role: identity.role };
}

async function createSession(identity: Identity, familyId?: string) {
  const refreshToken = createOpaqueToken();
  const sessionFamilyId = familyId || randomUUID();
  await db.insert(authSessions).values({
    id: randomUUID(),
    userId: identity.userId,
    familyId: sessionFamilyId,
    refreshTokenHash: hashOpaqueToken(refreshToken),
    expiresAt: Date.now() + refreshExpiryMs,
  });
  return {
    accessToken: createAccessToken({ sub: identity.userId, role: identity.role, institutionId: identity.institutionId }),
    refreshToken,
    user: publicUser(identity),
  };
}

// Zod validation schemas
const requestActivationSchema = z.object({
  institutionId: z.string().trim().min(1, "Institution ID is required"),
});

const verifyOtpSchema = z.object({
  institutionId: z.string().trim().min(1, "A valid institution ID and OTP are required"),
  otp: z.string().trim().regex(/^\d{6}$/, "A valid institution ID and OTP are required"),
});

const setPasswordSchema = z.object({
  institutionId: z.string().trim().min(1, "Institution ID, activation grant, and a 12-character password are required"),
  activationGrant: z.string().trim().min(1, "Institution ID, activation grant, and a 12-character password are required"),
  password: z.string().min(12, "Institution ID, activation grant, and a 12-character password are required").refine((value) => Buffer.byteLength(value, "utf8") <= 72, "Password must be at most 72 UTF-8 bytes"),
});

const loginSchema = z.object({
  institutionId: z.string().trim().min(1, "Institution ID and password are required"),
  password: z.string().min(1, "Institution ID and password are required").refine((value) => Buffer.byteLength(value, "utf8") <= 72, "Password must be at most 72 UTF-8 bytes"),
});

const refreshSchema = z.object({
  refreshToken: z.string().trim().min(1, "Refresh token is required"),
});

const forgotPasswordSchema = z.object({
  institutionId: z.string().trim().min(1, "Institution ID is required").max(254),
});

const resetPasswordSchema = z.object({
  institutionId: z.string().trim().min(1, "Institution ID, code and a 12-character password are required").max(254),
  otp: z.string().trim().regex(/^\d{6}$/, "Institution ID, code and a 12-character password are required"),
  password: z.string().min(12, "Password must be at least 12 characters").refine((value) => Buffer.byteLength(value, "utf8") <= 72, "Password must be at most 72 UTF-8 bytes"),
});

/** Reset codes live in the same table as activation codes under a separate key, so neither can be used for the other. */
function resetChallengeKey(canonicalInstitutionId: string): string {
  return `reset:${canonicalInstitutionId.trim().toLowerCase()}`;
}

const GENERIC_RESET_MESSAGE = "If the account exists and is activated, a reset code will be sent to its registered email";

const signupRequestSchema = z.object({
  institutionId: z.string().trim().min(3, "Enter your university or college number").max(40),
  email: z.email("Enter a valid email address").trim().max(254),
});

const signupCompleteSchema = z.object({
  institutionId: z.string().trim().min(3, "Enter your university or college number").max(40),
  otp: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code from your email"),
  password: z.string().min(12, "Password must be at least 12 characters").refine((value) => Buffer.byteLength(value, "utf8") <= 72, "Password must be at most 72 UTF-8 bytes"),
});

/** Sign-up codes use their own key so they can never be used for activation or reset. */
function signupChallengeKey(studentNumber: string): string {
  return `signup:${studentNumber.trim().toLowerCase()}`;
}

export const PENDING_APPROVAL_MESSAGE = "Your account is waiting for approval from your class teacher. You can sign in once it is approved.";

function maskEmail(email: string): string {
  const [local = "", domain = ""] = email.split("@");
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${"*".repeat(Math.max(1, local.length - visible.length))}@${domain}`;
}

/** The student and their login account for a number, if the college has them. */
async function findStudentForSignup(studentNumber: string) {
  const clean = studentNumber.trim().toLowerCase();
  const student = await db.select().from(students).where(sql`lower(${students.studentId}) = ${clean}`).get();
  if (!student?.isActive) return null;
  const user = student.userId ? await db.select().from(users).where(eq(users.id, student.userId)).get() : undefined;
  if (user && (user.role !== "STUDENT" || !user.isActive)) return null;
  return { student, user };
}

async function emailBelongsToAnotherAccount(email: string, userId: string | undefined): Promise<boolean> {
  const owner = await db.select({ id: users.id }).from(users).where(sql`lower(${users.contactEmail}) = ${email.toLowerCase()}`).get();
  return Boolean(owner && owner.id !== userId);
}

const logoutSchema = z.object({
  refreshToken: z.string().trim().optional(),
});

export interface AuthRouterOptions {
  enableRateLimits?: boolean;
}

export function createAuthRouter(options: AuthRouterOptions = {}): Router {
  const router = Router();
  const shouldSkip = () => !options.enableRateLimits && process.env.NODE_ENV === "test";

  const activationLimiter = rateLimit({
    store: new DatabaseRateLimitStore('activation'),
    windowMs: config.rateLimits.windowMs,
    max: config.rateLimits.activationMax,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => {
      const clientIp = ipKeyGenerator(req.ip ?? "127.0.0.1");
      const institutionId = typeof req.body?.institutionId === "string" ? req.body.institutionId.trim().toLowerCase() : "";
      return `${clientIp}:${institutionId}`;
    },
    skip: shouldSkip,
    message: { error: "Too many activation requests. Please try again later." },
  });

  const verifyOtpLimiter = rateLimit({
    store: new DatabaseRateLimitStore('verifyOtp'),
    windowMs: config.rateLimits.windowMs,
    max: config.rateLimits.verifyOtpMax,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => {
      const clientIp = ipKeyGenerator(req.ip ?? "127.0.0.1");
      const institutionId = typeof req.body?.institutionId === "string" ? req.body.institutionId.trim().toLowerCase() : "";
      return `${clientIp}:${institutionId}`;
    },
    skip: shouldSkip,
    message: { error: "Too many verification attempts. Please try again later." },
  });

  const loginAccountLimiter = rateLimit({
    store: new DatabaseRateLimitStore('loginAccount'),
    windowMs: config.rateLimits.windowMs,
    max: config.nodeEnv === 'development' ? 100 : config.rateLimits.loginAccountMax,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => {
      const institutionId = typeof req.body?.institutionId === "string" ? req.body.institutionId.trim().toLowerCase() : "";
      return institutionId;
    },
    skip: shouldSkip,
    message: { error: "Too many login attempts for this account. Please try again later." },
  });

  const loginIpLimiter = rateLimit({
    store: new DatabaseRateLimitStore('loginIp'),
    windowMs: config.rateLimits.windowMs,
    max: config.nodeEnv === 'development' ? 200 : config.rateLimits.loginIpMax,
    standardHeaders: true,
    legacyHeaders: false,
    skip: shouldSkip,
    message: { error: "Too many login attempts from this network. Please try again later." },
  });

  const refreshLimiter = rateLimit({
    store: new DatabaseRateLimitStore('refresh'),
    windowMs: config.rateLimits.windowMs,
    max: config.rateLimits.refreshMax,
    standardHeaders: true,
    legacyHeaders: false,
    skip: shouldSkip,
    message: { error: "Too many refresh requests. Please try again later." },
  });

  const meLimiter = rateLimit({
    store: new DatabaseRateLimitStore('me'),
    windowMs: config.rateLimits.windowMs,
    max: config.rateLimits.meMax,
    standardHeaders: true,
    legacyHeaders: false,
    skip: shouldSkip,
    message: { error: "Too many requests. Please try again later." },
  });

  const authIpLimiter = rateLimit({
    store: new DatabaseRateLimitStore('authIp'),
    windowMs: config.rateLimits.windowMs,
    max: config.rateLimits.loginIpMax * 2,
    standardHeaders: true,
    legacyHeaders: false,
    skip: shouldSkip,
    message: { error: 'Too many authentication requests from this network' },
  });

  router.post("/request-activation", authIpLimiter, activationLimiter, async (req, res) => {
    const result = requestActivationSchema.safeParse(req.body ?? {});
    if (!result.success) {
      return res.status(400).json({ error: result.error.issues[0]?.message ?? "Institution ID is required" });
    }
    const { institutionId } = result.data;

    try {
      const identity = await resolveIdentity(institutionId);
      if (!identity || !identity.isActive || !identity.contactEmail) {
        return res.status(202).json({ message: "If the account is eligible, an OTP will be sent to its registered contact method" });
      }
      if (identity.accountStatus !== "PRE_PROVISIONED") {
        return res.status(202).json({ message: "If the account is eligible, an OTP will be sent to its registered contact method" });
      }

      const otp = otpService.generateOtp();
      await db.insert(otpSessions).values({
        institutionId,
        otpHash: await bcrypt.hash(otp, 12),
        expiresAt: Date.now() + otpExpiryMs,
      }).onConflictDoUpdate({
        target: otpSessions.institutionId,
        set: { otpHash: await bcrypt.hash(otp, 12), expiresAt: Date.now() + otpExpiryMs, attempts: 0 },
      });
      await otpService.sendOtp(identity.contactEmail, otp);
      await audit("ACTIVATION_REQUESTED", `Activation OTP requested for ${identity.institutionId}`, identity.collegeId);
      return res.status(202).json({ message: "If the account is eligible, an OTP will be sent to its registered contact method" });
    } catch {
      return res.status(503).json({ error: "Activation is temporarily unavailable" });
    }
  });

  router.post("/verify-otp", authIpLimiter, verifyOtpLimiter, async (req, res) => {
    const result = verifyOtpSchema.safeParse(req.body ?? {});
    if (!result.success) {
      return res.status(400).json({ error: result.error.issues[0]?.message ?? "A valid institution ID and OTP are required" });
    }
    const { institutionId, otp } = result.data;

    const challenge = await db.select().from(otpSessions).where(eq(otpSessions.institutionId, institutionId)).get();
    if (!challenge || Date.now() > challenge.expiresAt) {
      if (challenge) await db.delete(otpSessions).where(eq(otpSessions.institutionId, institutionId));
      return res.status(400).json({ error: "OTP is invalid or expired" });
    }
    if (challenge.attempts >= 5) {
      await db.delete(otpSessions).where(eq(otpSessions.institutionId, institutionId));
      return res.status(429).json({ error: "Too many OTP attempts" });
    }
    if (!(await bcrypt.compare(otp, challenge.otpHash))) {
      await db.update(otpSessions).set({ attempts: sql`${otpSessions.attempts} + 1` }).where(and(eq(otpSessions.institutionId, institutionId), eq(otpSessions.otpHash, challenge.otpHash)));
      return res.status(400).json({ error: "OTP is invalid or expired" });
    }

    const identity = await resolveIdentity(institutionId, { persist: true });
    if (!identity || !identity.isActive || identity.accountStatus !== "PRE_PROVISIONED") {
      await db.delete(otpSessions).where(eq(otpSessions.institutionId, institutionId));
      return res.status(400).json({ error: "Account is not eligible for activation" });
    }
    const activationGrant = createOpaqueToken();
    const consumed = await db.transaction(async (tx) => {
      const deleted = await tx.delete(otpSessions).where(and(
        eq(otpSessions.institutionId, institutionId), eq(otpSessions.otpHash, challenge.otpHash),
        gt(otpSessions.expiresAt, Date.now()), lt(otpSessions.attempts, 5)
      )).returning({ id: otpSessions.institutionId });
      if (!deleted.length) return false;
      await tx.insert(activationGrants).values({
        id: randomUUID(),
        userId: identity.userId,
        tokenHash: hashOpaqueToken(activationGrant),
        expiresAt: Date.now() + grantExpiryMs,
      });
      return true;
    });
    if (!consumed) return res.status(400).json({ error: "OTP is invalid or expired" });
    await audit("OTP_VERIFIED", `Activation OTP verified for ${identity.userId}`, identity.collegeId);
    return res.json({ activationGrant, expiresInSeconds: grantExpiryMs / 1000 });
  });

  router.post("/set-password", authIpLimiter, async (req, res) => {
    const result = setPasswordSchema.safeParse(req.body ?? {});
    if (!result.success) {
      return res.status(400).json({ error: result.error.issues[0]?.message ?? "Institution ID, activation grant, and a 12-character password are required" });
    }
    const { institutionId, activationGrant, password } = result.data;

    const identity = await resolveIdentity(institutionId);
    if (!identity || !identity.isActive) return res.status(404).json({ error: "No active account was found for this ID" });
    if (identity.accountStatus === "ACTIVE") return res.status(409).json({ error: "This account is already activated" });

    const grant = await db.select().from(activationGrants).where(and(
      eq(activationGrants.userId, identity.userId),
      eq(activationGrants.tokenHash, hashOpaqueToken(activationGrant)),
      isNull(activationGrants.usedAt),
      gt(activationGrants.expiresAt, Date.now()),
    )).get();
    if (!grant) return res.status(401).json({ error: "Activation verification is required" });

    const passwordHash = await bcrypt.hash(password, 12);
    const activated = await db.transaction(async (tx) => {
      const claimed = await tx.update(activationGrants).set({ usedAt: Date.now() }).where(and(
        eq(activationGrants.id, grant.id), isNull(activationGrants.usedAt), gt(activationGrants.expiresAt, Date.now())
      )).returning({ id: activationGrants.id });
      if (!claimed.length) return false;
      const updated = await tx.update(users).set({ passwordHash, accountStatus: "ACTIVE" }).where(and(
        eq(users.id, identity.userId), eq(users.accountStatus, "PRE_PROVISIONED"), eq(users.isActive, true)
      )).returning({ id: users.id });
      return updated.length === 1;
    });
    if (!activated) return res.status(401).json({ error: "Activation verification is required" });
    await audit("ACTIVATION_COMPLETED", `Account activated for ${identity.userId}`, identity.collegeId);
    return res.status(204).send();
  });

  router.post("/signup/request", authIpLimiter, activationLimiter, async (req, res) => {
    const result = signupRequestSchema.safeParse(req.body ?? {});
    if (!result.success) return res.status(400).json({ error: result.error.issues[0]?.message ?? "Number and email are required" });
    const email = result.data.email.toLowerCase();

    const found = await findStudentForSignup(result.data.institutionId);
    if (!found) {
      return res.status(404).json({ error: "We could not find this number in the college list. Check it, or ask your class teacher." });
    }
    const status = found.user?.accountStatus ?? "PRE_PROVISIONED";
    if (status === "ACTIVE") return res.status(409).json({ error: "This number already has an account. Sign in, or use Forgot password." });
    if (status === "PENDING_APPROVAL") return res.status(409).json({ error: PENDING_APPROVAL_MESSAGE, code: "PENDING_APPROVAL" });
    if (await emailBelongsToAnotherAccount(email, found.user?.id)) {
      return res.status(409).json({ error: "This email is already linked to another account. Use a different email." });
    }

    try {
      const otp = otpService.generateOtp();
      const otpHash = await bcrypt.hash(otp, 12);
      const key = signupChallengeKey(found.student.studentId);
      await db.insert(otpSessions).values({ institutionId: key, otpHash, expiresAt: Date.now() + otpExpiryMs, pendingEmail: email })
        .onConflictDoUpdate({ target: otpSessions.institutionId, set: { otpHash, expiresAt: Date.now() + otpExpiryMs, attempts: 0, pendingEmail: email } });
      await otpService.sendOtp(email, otp);
      await audit("SIGNUP_CODE_SENT", JSON.stringify({ studentId: found.student.studentId }), found.user?.collegeId);
      return res.status(202).json({ message: `We sent a 6-digit code to ${maskEmail(email)}. It expires in 10 minutes.` });
    } catch {
      return res.status(503).json({ error: "Sign-up is temporarily unavailable. Please try again shortly." });
    }
  });

  router.post("/signup/complete", authIpLimiter, verifyOtpLimiter, async (req, res) => {
    const result = signupCompleteSchema.safeParse(req.body ?? {});
    if (!result.success) return res.status(400).json({ error: result.error.issues[0]?.message ?? "Number, code and password are required" });
    const { otp, password } = result.data;
    const invalid = () => res.status(400).json({ error: "The code is invalid or has expired. Request a new one." });

    const found = await findStudentForSignup(result.data.institutionId);
    if (!found) return invalid();
    const key = signupChallengeKey(found.student.studentId);
    const challenge = await db.select().from(otpSessions).where(eq(otpSessions.institutionId, key)).get();
    if (!challenge?.pendingEmail || Date.now() > challenge.expiresAt) {
      if (challenge) await db.delete(otpSessions).where(eq(otpSessions.institutionId, key));
      return invalid();
    }
    if (challenge.attempts >= 5) {
      await db.delete(otpSessions).where(eq(otpSessions.institutionId, key));
      return res.status(429).json({ error: "Too many attempts. Request a new code." });
    }
    if (!(await bcrypt.compare(otp, challenge.otpHash))) {
      await db.update(otpSessions).set({ attempts: sql`${otpSessions.attempts} + 1` }).where(and(eq(otpSessions.institutionId, key), eq(otpSessions.otpHash, challenge.otpHash)));
      return invalid();
    }

    const email = challenge.pendingEmail;
    const passwordHash = await bcrypt.hash(password, 12);
    let outcome: "ok" | "code" | "email" | "state";
    try {
      outcome = await db.transaction(async (tx) => {
        const consumed = await tx.delete(otpSessions).where(and(
          eq(otpSessions.institutionId, key), eq(otpSessions.otpHash, challenge.otpHash), gt(otpSessions.expiresAt, Date.now()), lt(otpSessions.attempts, 5),
        )).returning({ id: otpSessions.institutionId });
        if (!consumed.length) return "code";
        const owner = await tx.select({ id: users.id }).from(users).where(sql`lower(${users.contactEmail}) = ${email}`).get();
        if (owner && owner.id !== found.user?.id) return "email";
        let userId = found.user?.id;
        if (!userId) {
          userId = randomUUID();
          await tx.insert(users).values({ id: userId, role: "STUDENT", institutionId: found.student.studentId, contactEmail: email, passwordHash, accountStatus: "PENDING_APPROVAL" });
          await tx.update(students).set({ userId }).where(eq(students.id, found.student.id));
        } else {
          const updated = await tx.update(users).set({ contactEmail: email, passwordHash, accountStatus: "PENDING_APPROVAL", updatedAt: new Date().toISOString() })
            .where(and(eq(users.id, userId), eq(users.accountStatus, "PRE_PROVISIONED"), eq(users.isActive, true)))
            .returning({ id: users.id });
          if (!updated.length) return "state";
        }
        await tx.update(students).set({ contactEmail: email }).where(eq(students.id, found.student.id));
        return "ok";
      });
    } catch {
      // The unique email index is the final guard against a race between two sign-ups.
      outcome = "email";
    }
    if (outcome === "code") return invalid();
    if (outcome === "email") return res.status(409).json({ error: "This email is already linked to another account. Use a different email." });
    if (outcome === "state") return res.status(409).json({ error: "This number already has an account. Sign in, or use Forgot password." });

    await audit("SIGNUP_COMPLETED", JSON.stringify({ studentId: found.student.studentId }), found.user?.collegeId);
    return res.status(201).json({ status: "PENDING_APPROVAL", message: "Account created. Your class teacher will approve it soon; then you can sign in." });
  });

  const forgotPasswordLimiter = rateLimit({
    store: new DatabaseRateLimitStore('forgotPassword'),
    windowMs: config.rateLimits.windowMs,
    max: config.rateLimits.activationMax,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => {
      const clientIp = ipKeyGenerator(req.ip ?? "127.0.0.1");
      const institutionId = typeof req.body?.institutionId === "string" ? req.body.institutionId.trim().toLowerCase() : "";
      return `${clientIp}:${institutionId}`;
    },
    skip: shouldSkip,
    message: { error: "Too many reset requests. Please try again later." },
  });

  const resetPasswordLimiter = rateLimit({
    store: new DatabaseRateLimitStore('resetPassword'),
    windowMs: config.rateLimits.windowMs,
    max: config.rateLimits.verifyOtpMax,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => {
      const clientIp = ipKeyGenerator(req.ip ?? "127.0.0.1");
      const institutionId = typeof req.body?.institutionId === "string" ? req.body.institutionId.trim().toLowerCase() : "";
      return `${clientIp}:${institutionId}`;
    },
    skip: shouldSkip,
    message: { error: "Too many reset attempts. Please try again later." },
  });

  router.post("/forgot-password", authIpLimiter, forgotPasswordLimiter, async (req, res) => {
    const result = forgotPasswordSchema.safeParse(req.body ?? {});
    if (!result.success) {
      return res.status(400).json({ error: result.error.issues[0]?.message ?? "Institution ID is required" });
    }

    try {
      const identity = await resolveIdentity(result.data.institutionId);
      // Only activated accounts can reset; everything else gets the same reply so IDs can't be probed.
      if (!identity || !identity.isActive || identity.accountStatus !== "ACTIVE" || !identity.contactEmail) {
        return res.status(202).json({ message: GENERIC_RESET_MESSAGE });
      }

      const otp = otpService.generateOtp();
      const otpHash = await bcrypt.hash(otp, 12);
      const expiresAt = Date.now() + otpExpiryMs;
      await db.insert(otpSessions).values({
        institutionId: resetChallengeKey(identity.institutionId),
        otpHash,
        expiresAt,
      }).onConflictDoUpdate({
        target: otpSessions.institutionId,
        set: { otpHash, expiresAt, attempts: 0 },
      });
      await otpService.sendOtp(identity.contactEmail, otp);
      await audit("PASSWORD_RESET_REQUESTED", `Password reset code requested for ${identity.userId}`, identity.collegeId);
      return res.status(202).json({ message: GENERIC_RESET_MESSAGE });
    } catch {
      return res.status(503).json({ error: "Password reset is temporarily unavailable" });
    }
  });

  router.post("/reset-password", authIpLimiter, resetPasswordLimiter, async (req, res) => {
    const result = resetPasswordSchema.safeParse(req.body ?? {});
    if (!result.success) {
      return res.status(400).json({ error: result.error.issues[0]?.message ?? "Institution ID, code and a 12-character password are required" });
    }
    const { institutionId, otp, password } = result.data;
    const invalid = () => res.status(400).json({ error: "Reset code is invalid or expired" });

    const identity = await resolveIdentity(institutionId);
    if (!identity?.userId) return invalid();
    const key = resetChallengeKey(identity.institutionId);

    const challenge = await db.select().from(otpSessions).where(eq(otpSessions.institutionId, key)).get();
    if (!challenge || Date.now() > challenge.expiresAt || challenge.attempts >= 5) {
      if (challenge) await db.delete(otpSessions).where(eq(otpSessions.institutionId, key));
      return invalid();
    }
    if (!(await bcrypt.compare(otp, challenge.otpHash))) {
      await db.update(otpSessions).set({ attempts: sql`${otpSessions.attempts} + 1` })
        .where(and(eq(otpSessions.institutionId, key), eq(otpSessions.otpHash, challenge.otpHash)));
      return invalid();
    }
    if (!identity.isActive || identity.accountStatus !== "ACTIVE") {
      await db.delete(otpSessions).where(eq(otpSessions.institutionId, key));
      return invalid();
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const now = Date.now();
    const reset = await db.transaction(async (tx) => {
      // Consume the code atomically so two parallel requests cannot both use it.
      const consumed = await tx.delete(otpSessions).where(and(
        eq(otpSessions.institutionId, key), eq(otpSessions.otpHash, challenge.otpHash),
        gt(otpSessions.expiresAt, now), lt(otpSessions.attempts, 5),
      )).returning({ id: otpSessions.institutionId });
      if (!consumed.length) return false;
      const updated = await tx.update(users).set({ passwordHash }).where(and(
        eq(users.id, identity.userId), eq(users.accountStatus, "ACTIVE"), eq(users.isActive, true),
      )).returning({ id: users.id });
      if (updated.length !== 1) return false;
      // Sign the account out everywhere: whoever knew the old password loses access.
      await tx.update(authSessions).set({ revokedAt: now })
        .where(and(eq(authSessions.userId, identity.userId), isNull(authSessions.revokedAt)));
      return true;
    });
    if (!reset) return invalid();

    await audit("PASSWORD_RESET_COMPLETED", `Password reset for ${identity.userId}`, identity.collegeId);
    return res.status(204).send();
  });

  router.post("/login", loginIpLimiter, loginAccountLimiter, async (req, res) => {
    const result = loginSchema.safeParse(req.body ?? {});
    if (!result.success) {
      return res.status(400).json({ error: result.error.issues[0]?.message ?? "Institution ID and password are required" });
    }
    const { institutionId, password } = result.data;

    const identity = await resolveIdentity(institutionId);
    const user = identity ? await db.select().from(users).where(eq(users.id, identity.userId)).get() : undefined;
    const loginable = identity?.accountStatus === "ACTIVE" || identity?.accountStatus === "PENDING_APPROVAL";
    if (!identity || !identity.isActive || !loginable || !user?.passwordHash) {
      await audit("LOGIN_FAILED", JSON.stringify({ institutionId, reason: "invalid_credentials" }));
      return res.status(401).json({ error: "Invalid credentials" });
    }
    if (!(await bcrypt.compare(password, user.passwordHash))) {
      await audit("LOGIN_FAILED", JSON.stringify({ institutionId, userId: user.id, reason: "invalid_credentials" }));
      return res.status(401).json({ error: "Invalid credentials" });
    }
    if (identity.accountStatus === "PENDING_APPROVAL") {
      return res.status(403).json({ error: PENDING_APPROVAL_MESSAGE, code: "PENDING_APPROVAL" });
    }

    const session = await createSession(identity);
    await audit("LOGIN_SUCCESS", `Login for ${identity.userId}`, user.collegeId);
    return res.json(session);
  });

  router.post("/refresh", refreshLimiter, async (req, res) => {
    const result = refreshSchema.safeParse(req.body ?? {});
    if (!result.success) {
      return res.status(400).json({ error: result.error.issues[0]?.message ?? "Refresh token is required" });
    }
    const { refreshToken } = result.data;

    const tokenHash = hashOpaqueToken(refreshToken);
    const session = await db.select().from(authSessions).where(eq(authSessions.refreshTokenHash, tokenHash)).get();
    if (!session) return res.status(401).json({ error: "Invalid or expired refresh token" });

    // Reuse detection: If the refresh token was already revoked, an attacker is replaying it!
    if (session.revokedAt !== null) {
      logger.warn({
        event: 'refresh_token_reuse_detected',
        userId: session.userId,
        familyId: session.familyId,
        sessionId: session.id,
      });
      // Revoke the entire session family for this user
      await db.transaction(async (tx) => {
        if (session.familyId) {
          await tx.update(authSessions).set({ revokedAt: Date.now() }).where(and(eq(authSessions.familyId, session.familyId), isNull(authSessions.revokedAt)));
        } else {
          await tx.update(authSessions).set({ revokedAt: Date.now() }).where(and(eq(authSessions.userId, session.userId), isNull(authSessions.revokedAt)));
        }
        await tx.insert(auditLogs).values({
          id: randomUUID(),
          action: 'REFRESH_TOKEN_REUSE_DETECTED',
          details: JSON.stringify({ userId: session.userId, familyId: session.familyId }),
        });
      });
      return res.status(401).json({ error: "Refresh token reuse detected. All active sessions have been revoked." });
    }

    if (Date.now() > session.expiresAt) {
      return res.status(401).json({ error: "Invalid or expired refresh token" });
    }

    const user = await db.select().from(users).where(eq(users.id, session.userId)).get();
    if (!user?.institutionId || !validRole(user.role) || !user.isActive || user.accountStatus !== "ACTIVE") {
      return res.status(401).json({ error: "Session is no longer valid" });
    }
    const identity = await resolveIdentity(user.institutionId);
    if (!identity?.isActive) return res.status(401).json({ error: "Session is no longer valid" });

    const familyId = session.familyId || session.id;
    const newSession = await db.transaction(async (tx) => {
      const consumed = await tx.update(authSessions).set({ revokedAt: Date.now() }).where(and(
        eq(authSessions.id, session.id), isNull(authSessions.revokedAt), gt(authSessions.expiresAt, Date.now())
      )).returning({ id: authSessions.id });
      if (!consumed.length) {
        await tx.update(authSessions).set({ revokedAt: Date.now() }).where(eq(authSessions.familyId, familyId));
        return null;
      }
      const nextRefreshToken = createOpaqueToken();
      await tx.insert(authSessions).values({
        id: randomUUID(),
        userId: identity.userId,
        familyId,
        refreshTokenHash: hashOpaqueToken(nextRefreshToken),
        expiresAt: Date.now() + refreshExpiryMs,
      });
      return {
        accessToken: createAccessToken({ sub: identity.userId, role: identity.role, institutionId: identity.institutionId }),
        refreshToken: nextRefreshToken,
        user: publicUser(identity),
      };
    });
    if (!newSession) return res.status(401).json({ error: "Invalid or expired refresh token" });
    return res.json(newSession);
  });

  router.post("/logout", authIpLimiter, async (req, res) => {
    const result = logoutSchema.safeParse(req.body ?? {});
    if (result.success && result.data.refreshToken) {
      await db.update(authSessions).set({ revokedAt: Date.now() }).where(eq(authSessions.refreshTokenHash, hashOpaqueToken(result.data.refreshToken)));
    }
    return res.status(204).send();
  });

  router.get("/me", requireAuthentication, meLimiter, async (req, res) => {
    const user = await db.select().from(users).where(eq(users.id, req.auth!.sub)).get();
    if (!user?.institutionId || !user.isActive || user.accountStatus !== "ACTIVE" || !validRole(user.role)) {
      return res.status(401).json({ error: "Session is no longer valid" });
    }
    const identity = await resolveIdentity(user.institutionId);
    if (!identity?.isActive) return res.status(401).json({ error: "Session is no longer valid" });
    return res.json({ user: publicUser(identity) });
  });

  return router;
}

export const authRouter = createAuthRouter();
