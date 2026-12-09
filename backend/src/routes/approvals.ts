import { randomUUID } from 'node:crypto';
import { Router, type Request } from 'express';
import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db';
import { auditLogs, authSessions, enrollments, students, users } from '../db/schema';
import { requireAuthentication, requireRole } from '../middleware/auth';
import { describeSections, resolveSupervisionScope, type SupervisionScope } from '../services/supervision';

/**
 * Student sign-up approvals. A student who signed up with a personal email can
 * sign in only after their class teacher, their department's HOD, or an admin
 * approves the account.
 */
export const approvalsRouter = Router();

interface PendingStudent {
  userId: string;
  studentNumber: string;
  fullName: string;
  email: string | null;
  sectionId: string | null;
  className: string | null;
  room: string | null;
  sectionNeedsReview: boolean;
  requestedAt: string | null;
}

async function pendingStudentsFor(scope: SupervisionScope): Promise<PendingStudent[]> {
  const rows = await db.select({
    userId: users.id, studentNumber: students.studentId, fullName: students.fullName, email: users.contactEmail,
    requestedAt: users.updatedAt, studentRowId: students.id,
  })
    .from(users)
    .innerJoin(students, eq(students.userId, users.id))
    .where(and(eq(users.role, 'STUDENT'), eq(users.accountStatus, 'PENDING_APPROVAL'), eq(users.collegeId, scope.collegeId), eq(users.isActive, true)));
  if (!rows.length) return [];

  const enrollmentRows = await db.select().from(enrollments)
    .where(and(inArray(enrollments.studentId, rows.map((r) => r.studentRowId)), eq(enrollments.status, 'ACTIVE')));
  const enrollmentByStudent = new Map(enrollmentRows.map((e) => [e.studentId, e]));
  const classes = await describeSections([...new Set(enrollmentRows.map((e) => e.sectionId))]);

  const visible: PendingStudent[] = [];
  for (const row of rows) {
    const enrollment = enrollmentByStudent.get(row.studentRowId);
    // A student with no class yet can only be approved by an admin.
    if (!enrollment ? !scope.isAdmin : !scope.sectionIds.has(enrollment.sectionId)) continue;
    const info = enrollment ? classes.get(enrollment.sectionId) : undefined;
    visible.push({
      userId: row.userId,
      studentNumber: row.studentNumber,
      fullName: row.fullName,
      email: row.email,
      sectionId: enrollment?.sectionId ?? null,
      className: info?.label ?? null,
      room: info?.room ?? null,
      sectionNeedsReview: enrollment?.needsReview ?? false,
      requestedAt: row.requestedAt,
    });
  }
  return visible.sort((a, b) => (a.className ?? '').localeCompare(b.className ?? '') || a.studentNumber.localeCompare(b.studentNumber));
}

async function scopeFor(req: Request) {
  return resolveSupervisionScope(req.auth!.sub, req.auth!.role);
}

approvalsRouter.get('/students', requireAuthentication, requireRole('TEACHER', 'ADMIN'), async (req, res) => {
  const scope = await scopeFor(req);
  if (!scope) return res.status(403).json({ error: 'Your account is not linked to a college yet' });
  return res.json({ students: await pendingStudentsFor(scope) });
});

const decisionSchema = z.object({ userIds: z.array(z.string().trim().min(1)).max(500).optional() });

async function approve(scope: SupervisionScope, approverUserId: string, userIds: string[]): Promise<number> {
  if (!userIds.length) return 0;
  const updated = await db.update(users).set({ accountStatus: 'ACTIVE', updatedAt: new Date().toISOString() })
    .where(and(inArray(users.id, userIds), eq(users.accountStatus, 'PENDING_APPROVAL'), eq(users.collegeId, scope.collegeId)))
    .returning({ id: users.id });
  if (updated.length) {
    await db.insert(auditLogs).values({
      id: randomUUID(), action: 'STUDENT_ACCOUNT_APPROVED', collegeId: scope.collegeId,
      details: JSON.stringify({ approvedBy: approverUserId, userIds: updated.map((u) => u.id) }),
    });
  }
  return updated.length;
}

approvalsRouter.post('/students/approve-all', requireAuthentication, requireRole('TEACHER', 'ADMIN'), async (req, res) => {
  const parsed = decisionSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: 'userIds must be a list of account IDs' });
  const scope = await scopeFor(req);
  if (!scope) return res.status(403).json({ error: 'Your account is not linked to a college yet' });
  const visible = (await pendingStudentsFor(scope)).map((s) => s.userId);
  const wanted = parsed.data.userIds ? visible.filter((id) => parsed.data.userIds!.includes(id)) : visible;
  const approved = await approve(scope, req.auth!.sub, wanted);
  return res.json({ approved });
});

approvalsRouter.post('/students/:userId/approve', requireAuthentication, requireRole('TEACHER', 'ADMIN'), async (req, res) => {
  const scope = await scopeFor(req);
  if (!scope) return res.status(403).json({ error: 'Your account is not linked to a college yet' });
  const userId = String(req.params.userId);
  if (!(await pendingStudentsFor(scope)).some((s) => s.userId === userId)) {
    return res.status(404).json({ error: 'No pending sign-up was found for this student in your classes' });
  }
  await approve(scope, req.auth!.sub, [userId]);
  return res.json({ approved: 1 });
});

approvalsRouter.post('/students/:userId/reject', requireAuthentication, requireRole('TEACHER', 'ADMIN'), async (req, res) => {
  const scope = await scopeFor(req);
  if (!scope) return res.status(403).json({ error: 'Your account is not linked to a college yet' });
  const userId = String(req.params.userId);
  if (!(await pendingStudentsFor(scope)).some((s) => s.userId === userId)) {
    return res.status(404).json({ error: 'No pending sign-up was found for this student in your classes' });
  }
  // Rejecting frees the number and the email so the real student can sign up again.
  await db.transaction(async (tx) => {
    await tx.update(users).set({ accountStatus: 'PRE_PROVISIONED', contactEmail: null, passwordHash: null, updatedAt: new Date().toISOString() })
      .where(and(eq(users.id, userId), eq(users.accountStatus, 'PENDING_APPROVAL')));
    await tx.update(students).set({ contactEmail: '' }).where(eq(students.userId, userId));
    await tx.update(authSessions).set({ revokedAt: Date.now() }).where(eq(authSessions.userId, userId));
    await tx.insert(auditLogs).values({
      id: randomUUID(), action: 'STUDENT_SIGNUP_REJECTED', collegeId: scope.collegeId,
      details: JSON.stringify({ rejectedBy: req.auth!.sub, userId }),
    });
  });
  return res.json({ rejected: 1 });
});
