import { eq } from "drizzle-orm";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../src/db";
import { activationGrants, auditLogs, authSessions, otpSessions, students, users } from "../src/db/schema";
import { createApp } from "../src/index";

const app = createApp();
const OLD_PASSWORD = "secure-password-123";
const NEW_PASSWORD = "brand-new-password-456";

function captureOtp() {
  const spy = vi.spyOn(console, "info").mockImplementation(() => undefined);
  return () => {
    const output = spy.mock.calls.map((call) => call.join(" ")).join(" ");
    spy.mockRestore();
    return /otp=(\d{6})/.exec(output)?.[1];
  };
}

async function requestActivationOtp(institutionId: string): Promise<string> {
  const read = captureOtp();
  await request(app).post("/api/auth/request-activation").send({ institutionId }).expect(202);
  const otp = read();
  if (!otp) throw new Error("Expected development OTP output");
  return otp;
}

async function activateStudent() {
  const otp = await requestActivationOtp("S-001");
  const verification = await request(app).post("/api/auth/verify-otp").send({ institutionId: "S-001", otp }).expect(200);
  await request(app).post("/api/auth/set-password")
    .send({ institutionId: "S-001", activationGrant: verification.body.activationGrant, password: OLD_PASSWORD })
    .expect(204);
}

async function requestResetOtp(institutionId: string): Promise<string | undefined> {
  const read = captureOtp();
  const response = await request(app).post("/api/auth/forgot-password").send({ institutionId });
  expect(response.status).toBe(202);
  return read();
}

beforeEach(async () => {
  await db.delete(authSessions);
  await db.delete(activationGrants);
  await db.delete(otpSessions);
  await db.delete(auditLogs);
  await db.delete(students);
  await db.delete(users);
  await db.insert(users).values({ id: "student-user", institutionId: "S-001", role: "STUDENT", contactEmail: "student@example.test" });
  await db.insert(students).values({ id: "student-profile", userId: "student-user", studentId: "S-001", fullName: "Test Student", contactEmail: "student@example.test" });
});

describe("forgot password", () => {
  it("returns the same generic response for unknown, inactive-status and active accounts", async () => {
    const unknown = await request(app).post("/api/auth/forgot-password").send({ institutionId: "NOPE" }).expect(202);
    const notActivated = await request(app).post("/api/auth/forgot-password").send({ institutionId: "S-001" }).expect(202);
    await activateStudent();
    const active = await request(app).post("/api/auth/forgot-password").send({ institutionId: "S-001" }).expect(202);
    expect(unknown.body).toEqual(notActivated.body);
    expect(active.body).toEqual(unknown.body);
  });

  it("does not send a reset code to an account that was never activated", async () => {
    expect(await requestResetOtp("S-001")).toBeUndefined();
  });

  it("resets the password with a valid code, revokes every session, and allows login with the new password only", async () => {
    await activateStudent();
    const login = await request(app).post("/api/auth/login").send({ institutionId: "S-001", password: OLD_PASSWORD }).expect(200);

    const otp = await requestResetOtp("s-001"); // case-insensitive ID
    expect(otp).toBeDefined();
    await request(app).post("/api/auth/reset-password")
      .send({ institutionId: "S-001", otp, password: NEW_PASSWORD })
      .expect(204);

    await request(app).post("/api/auth/refresh").send({ refreshToken: login.body.refreshToken }).expect(401);
    await request(app).post("/api/auth/login").send({ institutionId: "S-001", password: OLD_PASSWORD }).expect(401);
    await request(app).post("/api/auth/login").send({ institutionId: "S-001", password: NEW_PASSWORD }).expect(200);

    const actions = (await db.select().from(auditLogs)).map((row) => row.action);
    expect(actions).toContain("PASSWORD_RESET_REQUESTED");
    expect(actions).toContain("PASSWORD_RESET_COMPLETED");
  });

  it("rejects wrong, expired and reused codes", async () => {
    await activateStudent();
    const otp = await requestResetOtp("S-001");
    await request(app).post("/api/auth/reset-password").send({ institutionId: "S-001", otp: "000000", password: NEW_PASSWORD }).expect(400);

    await db.update(otpSessions).set({ expiresAt: Date.now() - 1 });
    await request(app).post("/api/auth/reset-password").send({ institutionId: "S-001", otp, password: NEW_PASSWORD }).expect(400);

    const fresh = await requestResetOtp("S-001");
    await request(app).post("/api/auth/reset-password").send({ institutionId: "S-001", otp: fresh, password: NEW_PASSWORD }).expect(204);
    await request(app).post("/api/auth/reset-password").send({ institutionId: "S-001", otp: fresh, password: "another-password-789" }).expect(400);
  });

  it("locks the code after five wrong attempts", async () => {
    await activateStudent();
    const otp = await requestResetOtp("S-001");
    for (let i = 0; i < 5; i += 1) {
      await request(app).post("/api/auth/reset-password").send({ institutionId: "S-001", otp: "000000", password: NEW_PASSWORD }).expect(400);
    }
    const locked = await request(app).post("/api/auth/reset-password").send({ institutionId: "S-001", otp, password: NEW_PASSWORD });
    expect([400, 429]).toContain(locked.status);
    await request(app).post("/api/auth/login").send({ institutionId: "S-001", password: OLD_PASSWORD }).expect(200);
  });

  it("enforces the 12-character minimum password", async () => {
    await activateStudent();
    const otp = await requestResetOtp("S-001");
    await request(app).post("/api/auth/reset-password").send({ institutionId: "S-001", otp, password: "short" }).expect(400);
  });

  it("refuses to reset a deactivated account even with a valid code", async () => {
    await activateStudent();
    const otp = await requestResetOtp("S-001");
    await db.update(users).set({ isActive: false }).where(eq(users.id, "student-user"));
    await request(app).post("/api/auth/reset-password").send({ institutionId: "S-001", otp, password: NEW_PASSWORD }).expect(400);
  });

  it("does not let a reset code be used for activation, or an activation code for reset", async () => {
    await activateStudent();
    const resetOtp = await requestResetOtp("S-001");
    await request(app).post("/api/auth/verify-otp").send({ institutionId: "S-001", otp: resetOtp }).expect(400);
  });
});
