import { randomUUID } from 'node:crypto';
import { Router, type Request } from 'express';
import { and, asc, count, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db';
import {
  attendanceRecords, auditLogs, classGroupMembers, departments, enrollments, programs, sections, semesters, students,
  subjectOfferings, subjects, teachers, teachingAssignments, users,
} from '../db/schema';
import { requireAuthentication, requireCollege, requireRole } from '../middleware/auth';

/**
 * Admin academic setup: classes, subjects, who teaches what, and moving
 * students between classes. Everything is limited to the admin's college.
 */
export const adminAcademicRouter = Router();
// Guards are listed on every route so the route security audit can see them.
const guard = [requireAuthentication, requireRole('ADMIN'), requireCollege];

async function audit(req: Request, action: string, details: Record<string, unknown>) {
  await db.insert(auditLogs).values({ id: randomUUID(), action, collegeId: req.collegeId!, details: JSON.stringify({ ...details, by: req.auth!.sub }) });
}

/** Classes of the college with their programme, department and semester. */
async function collegeClasses(collegeId: string) {
  return db.select({
    sectionId: sections.id, sectionName: sections.name, room: sections.room, floor: sections.floor,
    classTeacherId: sections.classTeacherId, semesterId: sections.semesterId, academicYearId: sections.academicYearId,
    semesterNumber: semesters.number, programId: programs.id, programCode: programs.code, programName: programs.name,
    departmentId: departments.id, departmentName: departments.name,
  })
    .from(sections)
    .innerJoin(programs, eq(sections.programId, programs.id))
    .innerJoin(departments, eq(programs.departmentId, departments.id))
    .innerJoin(semesters, eq(sections.semesterId, semesters.id))
    .where(and(eq(departments.institutionId, collegeId), eq(sections.isActive, true)))
    .orderBy(asc(programs.code), asc(semesters.number), asc(sections.name));
}

async function classInCollege(collegeId: string, sectionId: string) {
  return (await collegeClasses(collegeId)).find((c) => c.sectionId === sectionId);
}

async function teacherInCollege(collegeId: string, teacherId: string) {
  return db.select({ id: teachers.id, fullName: teachers.fullName }).from(teachers).innerJoin(users, eq(teachers.userId, users.id))
    .where(and(eq(teachers.id, teacherId), eq(users.collegeId, collegeId), eq(teachers.isActive, true))).get();
}

async function studentInCollege(collegeId: string, studentId: string) {
  return db.select({ id: students.id, studentId: students.studentId }).from(students).innerJoin(users, eq(students.userId, users.id))
    .where(and(eq(students.id, studentId), eq(users.collegeId, collegeId))).get();
}

const label = (c: { programCode: string; semesterNumber: number; sectionName: string }) => `${c.programCode} · Sem ${c.semesterNumber} · ${c.sectionName}`;

adminAcademicRouter.get('/classes', ...guard, async (req, res) => {
  const classes = await collegeClasses(req.collegeId!);
  const sectionIds = classes.map((c) => c.sectionId);
  const counts = sectionIds.length
    ? await db.select({
      sectionId: enrollments.sectionId, students: count(),
      review: sql<number>`sum(case when ${enrollments.needsReview} then 1 else 0 end)`,
    }).from(enrollments).where(and(inArray(enrollments.sectionId, sectionIds), eq(enrollments.status, 'ACTIVE'))).groupBy(enrollments.sectionId)
    : [];
  const countBySection = new Map(counts.map((c) => [c.sectionId, c]));
  const teacherRows = await db.select({ id: teachers.id, fullName: teachers.fullName }).from(teachers)
    .innerJoin(users, eq(teachers.userId, users.id)).where(eq(users.collegeId, req.collegeId!));
  const teacherName = new Map(teacherRows.map((t) => [t.id, t.fullName]));
  const departmentRows = await db.select().from(departments).where(eq(departments.institutionId, req.collegeId!)).orderBy(asc(departments.name));

  return res.json({
    departments: departmentRows.map((d) => ({
      id: d.id, code: d.code, name: d.name, hodTeacherId: d.hodTeacherId, hodName: d.hodTeacherId ? teacherName.get(d.hodTeacherId) ?? null : null,
    })),
    classes: classes.map((c) => ({
      sectionId: c.sectionId, label: label(c), programCode: c.programCode, programName: c.programName,
      departmentId: c.departmentId, departmentName: c.departmentName, semesterNumber: c.semesterNumber, sectionName: c.sectionName,
      room: c.room, floor: c.floor, classTeacherId: c.classTeacherId,
      classTeacherName: c.classTeacherId ? teacherName.get(c.classTeacherId) ?? null : null,
      studentCount: Number(countBySection.get(c.sectionId)?.students ?? 0),
      needsReviewCount: Number(countBySection.get(c.sectionId)?.review ?? 0),
    })),
  });
});

adminAcademicRouter.get('/classes/:sectionId', ...guard, async (req, res) => {
  const info = await classInCollege(req.collegeId!, String(req.params.sectionId));
  if (!info) return res.status(404).json({ error: 'Class not found' });

  const roster = await db.select({
    studentId: students.id, studentNumber: students.studentId, fullName: students.fullName,
    accountStatus: users.accountStatus, needsReview: enrollments.needsReview,
  })
    .from(enrollments)
    .innerJoin(students, eq(enrollments.studentId, students.id))
    .leftJoin(users, eq(students.userId, users.id))
    .where(and(eq(enrollments.sectionId, info.sectionId), eq(enrollments.status, 'ACTIVE')))
    .orderBy(asc(students.studentId));

  const offerings = await db.select({ offeringId: subjectOfferings.id, subjectId: subjects.id, code: subjects.code, name: subjects.name, credits: subjects.credits })
    .from(subjectOfferings).innerJoin(subjects, eq(subjectOfferings.subjectId, subjects.id))
    .where(and(eq(subjectOfferings.sectionId, info.sectionId), eq(subjectOfferings.isActive, true)))
    .orderBy(asc(subjects.code));
  const assignments = offerings.length
    ? await db.select({ offeringId: teachingAssignments.subjectOfferingId, teacherId: teachers.id, teacherName: teachers.fullName })
      .from(teachingAssignments).innerJoin(teachers, eq(teachingAssignments.teacherId, teachers.id))
      .where(and(inArray(teachingAssignments.subjectOfferingId, offerings.map((o) => o.offeringId)), eq(teachingAssignments.isActive, true), eq(teachingAssignments.assignmentRole, 'PRIMARY')))
    : [];
  const teacherByOffering = new Map(assignments.map((a) => [a.offeringId, a]));
  const classTeacher = info.classTeacherId ? await db.select({ fullName: teachers.fullName }).from(teachers).where(eq(teachers.id, info.classTeacherId)).get() : undefined;

  return res.json({
    class: { ...info, label: label(info), classTeacherName: classTeacher?.fullName ?? null },
    students: roster.map((s) => ({ ...s, accountStatus: s.accountStatus ?? 'PRE_PROVISIONED' })),
    subjects: offerings.map((o) => ({ ...o, teacherId: teacherByOffering.get(o.offeringId)?.teacherId ?? null, teacherName: teacherByOffering.get(o.offeringId)?.teacherName ?? null })),
  });
});

adminAcademicRouter.get('/subjects', ...guard, async (req, res) => {
  const departmentId = typeof req.query.departmentId === 'string' ? req.query.departmentId : undefined;
  const rows = await db.select({ id: subjects.id, departmentId: subjects.departmentId, code: subjects.code, name: subjects.name, credits: subjects.credits })
    .from(subjects).innerJoin(departments, eq(subjects.departmentId, departments.id))
    .where(and(eq(departments.institutionId, req.collegeId!), eq(subjects.isActive, true), ...(departmentId ? [eq(subjects.departmentId, departmentId)] : [])))
    .orderBy(asc(subjects.code));
  return res.json({ subjects: rows });
});

const createSubjectSchema = z.object({
  departmentId: z.string().trim().min(1),
  code: z.string().trim().min(2, 'Subject code is required').max(20).transform((v) => v.toUpperCase()),
  name: z.string().trim().min(2, 'Subject name is required').max(120),
  credits: z.number().int().min(0).max(20).optional(),
});

adminAcademicRouter.post('/subjects', ...guard, async (req, res) => {
  const parsed = createSubjectSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid subject' });
  const { departmentId, code, name, credits } = parsed.data;
  const department = await db.select().from(departments).where(and(eq(departments.id, departmentId), eq(departments.institutionId, req.collegeId!))).get();
  if (!department) return res.status(404).json({ error: 'Department not found' });
  const existing = await db.select().from(subjects).where(and(eq(subjects.departmentId, departmentId), eq(subjects.code, code))).get();
  if (existing?.isActive) return res.status(409).json({ error: `Subject ${code} already exists in ${department.name}` });

  const id = existing?.id ?? randomUUID();
  if (existing) await db.update(subjects).set({ name, credits: credits ?? null, isActive: true }).where(eq(subjects.id, id));
  else await db.insert(subjects).values({ id, departmentId, code, name, credits: credits ?? null });
  await audit(req, 'SUBJECT_CREATED', { subjectId: id, code });
  return res.status(201).json({ subject: { id, departmentId, code, name, credits: credits ?? null } });
});

/** Puts a teacher on an offering as its only primary teacher (or removes the teacher with null). */
async function setOfferingTeacher(tx: any, offeringId: string, sectionId: string, teacherId: string | null) {
  await tx.update(teachingAssignments).set({ isActive: false })
    .where(and(eq(teachingAssignments.subjectOfferingId, offeringId), eq(teachingAssignments.assignmentRole, 'PRIMARY')));
  if (!teacherId) return;
  const existing = await tx.select().from(teachingAssignments)
    .where(and(eq(teachingAssignments.subjectOfferingId, offeringId), eq(teachingAssignments.teacherId, teacherId))).get();
  if (existing) await tx.update(teachingAssignments).set({ isActive: true, assignmentRole: 'PRIMARY' }).where(eq(teachingAssignments.id, existing.id));
  else await tx.insert(teachingAssignments).values({ id: randomUUID(), teacherId, subjectOfferingId: offeringId, assignmentRole: 'PRIMARY' });
  // Subject teachers join the class group so Class Hub works for them.
  const member = await tx.select().from(classGroupMembers).where(and(eq(classGroupMembers.sectionId, sectionId), eq(classGroupMembers.teacherId, teacherId))).get();
  if (!member) await tx.insert(classGroupMembers).values({ id: randomUUID(), sectionId, teacherId, role: 'SUBJECT_TEACHER' });
}

const addOfferingSchema = z.object({ subjectId: z.string().trim().min(1), teacherId: z.string().trim().min(1).nullable().optional() });

adminAcademicRouter.post('/classes/:sectionId/subjects', ...guard, async (req, res) => {
  const parsed = addOfferingSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: 'subjectId is required' });
  const info = await classInCollege(req.collegeId!, String(req.params.sectionId));
  if (!info) return res.status(404).json({ error: 'Class not found' });
  const subject = await db.select().from(subjects).innerJoin(departments, eq(subjects.departmentId, departments.id))
    .where(and(eq(subjects.id, parsed.data.subjectId), eq(departments.institutionId, req.collegeId!), eq(subjects.isActive, true))).get();
  if (!subject) return res.status(404).json({ error: 'Subject not found' });
  const teacherId = parsed.data.teacherId ?? null;
  if (teacherId && !(await teacherInCollege(req.collegeId!, teacherId))) return res.status(404).json({ error: 'Teacher not found' });

  const existing = await db.select().from(subjectOfferings).where(and(
    eq(subjectOfferings.subjectId, parsed.data.subjectId), eq(subjectOfferings.sectionId, info.sectionId), eq(subjectOfferings.semesterId, info.semesterId),
  )).get();
  if (existing?.isActive) return res.status(409).json({ error: 'This class already has that subject' });

  const offeringId = existing?.id ?? randomUUID();
  await db.transaction(async (tx) => {
    if (existing) await tx.update(subjectOfferings).set({ isActive: true }).where(eq(subjectOfferings.id, offeringId));
    else await tx.insert(subjectOfferings).values({ id: offeringId, subjectId: parsed.data.subjectId, sectionId: info.sectionId, semesterId: info.semesterId });
    await setOfferingTeacher(tx, offeringId, info.sectionId, teacherId);
  });
  await audit(req, 'SUBJECT_OFFERED', { offeringId, sectionId: info.sectionId, subjectId: parsed.data.subjectId, teacherId });
  return res.status(201).json({ offeringId });
});

async function offeringInCollege(collegeId: string, offeringId: string) {
  const offering = await db.select().from(subjectOfferings).where(eq(subjectOfferings.id, offeringId)).get();
  if (!offering || !(await classInCollege(collegeId, offering.sectionId))) return undefined;
  return offering;
}

adminAcademicRouter.put('/offerings/:offeringId/teacher', ...guard, async (req, res) => {
  const parsed = z.object({ teacherId: z.string().trim().min(1).nullable() }).safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: 'teacherId is required (or null to clear)' });
  const offering = await offeringInCollege(req.collegeId!, String(req.params.offeringId));
  if (!offering?.isActive) return res.status(404).json({ error: 'Subject not found for this class' });
  if (parsed.data.teacherId && !(await teacherInCollege(req.collegeId!, parsed.data.teacherId))) return res.status(404).json({ error: 'Teacher not found' });
  await db.transaction((tx) => setOfferingTeacher(tx, offering.id, offering.sectionId, parsed.data.teacherId));
  await audit(req, 'SUBJECT_TEACHER_ASSIGNED', { offeringId: offering.id, teacherId: parsed.data.teacherId });
  return res.json({ offeringId: offering.id, teacherId: parsed.data.teacherId });
});

adminAcademicRouter.delete('/offerings/:offeringId', ...guard, async (req, res) => {
  const offering = await offeringInCollege(req.collegeId!, String(req.params.offeringId));
  if (!offering?.isActive) return res.status(404).json({ error: 'Subject not found for this class' });
  // Soft removal keeps past attendance and marks intact.
  await db.transaction(async (tx) => {
    await tx.update(subjectOfferings).set({ isActive: false }).where(eq(subjectOfferings.id, offering.id));
    await tx.update(teachingAssignments).set({ isActive: false }).where(eq(teachingAssignments.subjectOfferingId, offering.id));
  });
  await audit(req, 'SUBJECT_REMOVED_FROM_CLASS', { offeringId: offering.id });
  return res.status(204).send();
});

adminAcademicRouter.put('/students/:studentId/class', ...guard, async (req, res) => {
  const parsed = z.object({ sectionId: z.string().trim().min(1) }).safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: 'sectionId is required' });
  const student = await studentInCollege(req.collegeId!, String(req.params.studentId));
  const target = await classInCollege(req.collegeId!, parsed.data.sectionId);
  if (!student || !target) return res.status(404).json({ error: 'Student or class not found' });

  const current = await db.select().from(enrollments).where(and(eq(enrollments.studentId, student.id), eq(enrollments.status, 'ACTIVE'))).get();
  await db.transaction(async (tx) => {
    // Clear any old, inactive enrollment row that would collide with the move.
    await tx.delete(enrollments).where(and(
      eq(enrollments.studentId, student.id), eq(enrollments.sectionId, target.sectionId), eq(enrollments.semesterId, target.semesterId),
      sql`${enrollments.status} <> 'ACTIVE'`,
    ));
    if (current) {
      await tx.update(enrollments).set({ sectionId: target.sectionId, semesterId: target.semesterId, academicYearId: target.academicYearId, needsReview: false })
        .where(eq(enrollments.id, current.id));
    } else {
      await tx.insert(enrollments).values({ id: randomUUID(), studentId: student.id, sectionId: target.sectionId, semesterId: target.semesterId, academicYearId: target.academicYearId });
    }
  });
  await audit(req, 'STUDENT_MOVED', { studentId: student.studentId, from: current?.sectionId ?? null, to: target.sectionId });
  return res.json({ studentId: student.id, sectionId: target.sectionId });
});

adminAcademicRouter.post('/students/:studentId/confirm-class', ...guard, async (req, res) => {
  const student = await studentInCollege(req.collegeId!, String(req.params.studentId));
  if (!student) return res.status(404).json({ error: 'Student not found' });
  await db.update(enrollments).set({ needsReview: false }).where(and(eq(enrollments.studentId, student.id), eq(enrollments.status, 'ACTIVE')));
  return res.json({ studentId: student.id, needsReview: false });
});

const updateTeacherSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  department: z.string().trim().max(120).nullable().optional(),
  designation: z.string().trim().max(120).nullable().optional(),
  isActive: z.boolean().optional(),
});

adminAcademicRouter.patch('/teachers/:teacherId', ...guard, async (req, res) => {
  const parsed = updateTeacherSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid teacher details' });
  const teacher = await db.select({ id: teachers.id, userId: teachers.userId }).from(teachers).innerJoin(users, eq(teachers.userId, users.id))
    .where(and(eq(teachers.id, String(req.params.teacherId)), eq(users.collegeId, req.collegeId!))).get();
  if (!teacher) return res.status(404).json({ error: 'Teacher not found' });
  const changes = Object.fromEntries(Object.entries(parsed.data).filter(([, v]) => v !== undefined));
  if (!Object.keys(changes).length) return res.status(400).json({ error: 'Nothing to update' });
  await db.update(teachers).set(changes).where(eq(teachers.id, teacher.id));
  await audit(req, parsed.data.isActive === false ? 'FACULTY_DEACTIVATED' : 'FACULTY_UPDATED', { teacherId: teacher.id, fields: Object.keys(changes) });
  return res.json({ teacherId: teacher.id, ...changes });
});

// ---------------------------------------------------------------------------
// Attendance review: present + late count as attended (same rule as students see).
// ---------------------------------------------------------------------------

interface StudentAttendance { studentId: string; studentNumber: string; fullName: string; sectionId: string; attended: number; total: number; percent: number }

async function attendanceBySection(sectionIds: string[]): Promise<StudentAttendance[]> {
  if (!sectionIds.length) return [];
  const roster = await db.select({ studentId: students.id, studentNumber: students.studentId, fullName: students.fullName, sectionId: enrollments.sectionId })
    .from(enrollments).innerJoin(students, eq(enrollments.studentId, students.id))
    .where(and(inArray(enrollments.sectionId, sectionIds), eq(enrollments.status, 'ACTIVE'), eq(students.isActive, true)));
  const totals = await db.select({
    studentId: attendanceRecords.studentId, total: count(),
    attended: sql<number>`sum(case when ${attendanceRecords.status} in ('PRESENT','LATE') then 1 else 0 end)`,
  }).from(attendanceRecords).where(inArray(attendanceRecords.sectionId, sectionIds)).groupBy(attendanceRecords.studentId);
  const byStudent = new Map(totals.map((t) => [t.studentId, t]));
  return roster.map((r) => {
    const t = byStudent.get(r.studentId);
    const total = Number(t?.total ?? 0);
    const attended = Number(t?.attended ?? 0);
    return { ...r, total, attended, percent: total ? Math.round((attended / total) * 1000) / 10 : 100 };
  });
}

adminAcademicRouter.get('/attendance-review', ...guard, async (req, res) => {
  const threshold = Math.min(100, Math.max(1, Number(req.query.threshold) || 75));
  const classes = await collegeClasses(req.collegeId!);
  const rows = await attendanceBySection(classes.map((c) => c.sectionId));
  const labelBySection = new Map(classes.map((c) => [c.sectionId, label(c)]));

  const summary = classes.map((c) => {
    const inClass = rows.filter((r) => r.sectionId === c.sectionId);
    const tracked = inClass.filter((r) => r.total > 0);
    const average = tracked.length ? Math.round((tracked.reduce((sum, r) => sum + r.percent, 0) / tracked.length) * 10) / 10 : null;
    return {
      sectionId: c.sectionId, label: label(c), programCode: c.programCode, students: inClass.length,
      averagePercent: average, belowThreshold: tracked.filter((r) => r.percent < threshold).length,
    };
  });
  const below = rows.filter((r) => r.total > 0 && r.percent < threshold)
    .sort((a, b) => a.percent - b.percent)
    .map((r) => ({ ...r, classLabel: labelBySection.get(r.sectionId) ?? '' }));
  return res.json({ threshold, classes: summary, belowThreshold: below });
});

adminAcademicRouter.get('/attendance-review/classes/:sectionId', ...guard, async (req, res) => {
  const info = await classInCollege(req.collegeId!, String(req.params.sectionId));
  if (!info) return res.status(404).json({ error: 'Class not found' });
  const rows = (await attendanceBySection([info.sectionId])).sort((a, b) => a.percent - b.percent || a.studentNumber.localeCompare(b.studentNumber));
  const subjectRows = await db.select({
    subjectId: attendanceRecords.subjectId, subjectName: subjects.name, total: count(),
    attended: sql<number>`sum(case when ${attendanceRecords.status} in ('PRESENT','LATE') then 1 else 0 end)`,
  }).from(attendanceRecords).leftJoin(subjects, eq(attendanceRecords.subjectId, subjects.id))
    .where(eq(attendanceRecords.sectionId, info.sectionId)).groupBy(attendanceRecords.subjectId, subjects.name);
  return res.json({
    class: { sectionId: info.sectionId, label: label(info) },
    students: rows,
    bySubject: subjectRows.map((s) => ({
      subjectName: s.subjectName ?? 'General', total: Number(s.total), attended: Number(s.attended),
      percent: Number(s.total) ? Math.round((Number(s.attended) / Number(s.total)) * 1000) / 10 : 100,
    })),
  });
});
