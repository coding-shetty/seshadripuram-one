import { assertTestDatabaseSafe } from '../../src/db/guard';

/**
 * Asserts that the current runtime database target is safely confirmed to be
 * an isolated temporary test database before executing destructive DELETE statements.
 */
export function assertSafeCleanup(): void {
  assertTestDatabaseSafe();
}

/** Deletes every row from every application table, children first. */
export async function resetAllTables(): Promise<void> {
  assertTestDatabaseSafe();
  const { db } = await import('../../src/db');
  const s = await import('../../src/db/schema');
  const order = [
    s.subjectResources, s.classGroupComments, s.classGroupPosts, s.classGroupMembers, s.leaveRequests,
    s.studentMarks, s.assessments, s.attendanceRecords, s.timetableEntries, s.announcements, s.importJobs,
    s.teachingAssignments, s.enrollments, s.subjectOfferings, s.subjects, s.sections, s.programs,
    s.semesters, s.academicYears, s.activationGrants, s.authSessions, s.otpSessions, s.rateLimitBuckets,
    s.students, s.auditLogs,
  ];
  for (const table of order) await db.delete(table);
  await db.update(s.departments).set({ hodTeacherId: null });
  await db.delete(s.teachers);
  await db.delete(s.departments);
  await db.delete(s.users);
  await db.delete(s.institutions);
}
