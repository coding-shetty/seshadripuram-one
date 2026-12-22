import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { and, asc, eq, inArray, ne } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db';
import { insertInBatches } from '../db/batch';
import { auditLogs, departments, subjectOfferings, subjects, teachers, teachingAssignments, timetableEntries, users } from '../db/schema';
import { requireAuthentication, requireRole } from '../middleware/auth';
import { describeSections, resolveSupervisionScope } from '../services/supervision';

/**
 * Weekly timetable per class. The admin, the class teacher and the department
 * HOD can edit it; subject teachers can view it. Students read their own
 * timetable through GET /api/academic/timetable.
 */
export const timetableRouter = Router();

const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Times must be HH:MM (24-hour)');

const entrySchema = z.object({
  dayOfWeek: z.number().int().min(1).max(6),
  startTime: time,
  endTime: time,
  subjectId: z.string().trim().min(1).optional(),
  subject: z.string().trim().min(1).max(80).optional(),
  teacherId: z.string().trim().min(1).nullable().optional(),
  room: z.string().trim().max(40).optional(),
}).refine((e) => e.startTime < e.endTime, { message: 'Each period must end after it starts' })
  .refine((e) => e.subjectId || e.subject, { message: 'Each period needs a subject (or a label such as "Library")' });

const saveSchema = z.object({ entries: z.array(entrySchema).max(80) });

async function access(userId: string, role: 'ADMIN' | 'TEACHER', sectionId: string) {
  const scope = await resolveSupervisionScope(userId, role);
  const info = scope ? (await describeSections([sectionId])).get(sectionId) : undefined;
  if (!scope || !info) return null;
  const department = await db.select({ institutionId: departments.institutionId }).from(departments).where(eq(departments.id, info.departmentId)).get();
  if (department?.institutionId !== scope.collegeId) return null;

  const canEdit = scope.isAdmin || scope.sectionIds.has(sectionId);
  let canView = canEdit;
  if (!canView && scope.teacherId) {
    const teaches = await db.select({ id: teachingAssignments.id }).from(teachingAssignments)
      .innerJoin(subjectOfferings, eq(teachingAssignments.subjectOfferingId, subjectOfferings.id))
      .where(and(eq(teachingAssignments.teacherId, scope.teacherId), eq(teachingAssignments.isActive, true), eq(subjectOfferings.sectionId, sectionId))).get();
    canView = Boolean(teaches);
  }
  return canView ? { scope, canEdit, info } : null;
}

// Classes whose timetable the caller can edit (class teacher / HOD / admin).
timetableRouter.get('/my-classes', requireAuthentication, requireRole('ADMIN', 'TEACHER'), async (req, res) => {
  const scope = await resolveSupervisionScope(req.auth!.sub, req.auth!.role);
  if (!scope) return res.json({ classes: [] });
  const info = await describeSections([...scope.sectionIds]);
  const classes = [...info.values()]
    .map((c) => ({ sectionId: c.sectionId, label: c.label, room: c.room, isClassTeacher: scope.classTeacherOf.has(c.sectionId) }))
    .sort((a, b) => Number(b.isClassTeacher) - Number(a.isClassTeacher) || a.label.localeCompare(b.label));
  return res.json({ classes });
});

timetableRouter.get('/classes/:sectionId', requireAuthentication, requireRole('ADMIN', 'TEACHER'), async (req, res) => {
  const sectionId = String(req.params.sectionId);
  const allowed = await access(req.auth!.sub, req.auth!.role as 'ADMIN' | 'TEACHER', sectionId);
  if (!allowed) return res.status(404).json({ error: 'Class not found' });

  const entries = await db.select({
    id: timetableEntries.id, dayOfWeek: timetableEntries.dayOfWeek, startTime: timetableEntries.startTime, endTime: timetableEntries.endTime,
    subject: timetableEntries.subject, teacherId: timetableEntries.teacherId, teacherName: timetableEntries.teacherName, room: timetableEntries.room,
  }).from(timetableEntries)
    .where(and(eq(timetableEntries.sectionId, sectionId), eq(timetableEntries.isActive, true)))
    .orderBy(asc(timetableEntries.dayOfWeek), asc(timetableEntries.startTime));

  // Subjects of the class with their teachers, to fill the editor's pickers.
  const offered = await db.select({ subjectId: subjects.id, code: subjects.code, name: subjects.name, offeringId: subjectOfferings.id })
    .from(subjectOfferings).innerJoin(subjects, eq(subjectOfferings.subjectId, subjects.id))
    .where(and(eq(subjectOfferings.sectionId, sectionId), eq(subjectOfferings.isActive, true))).orderBy(asc(subjects.code));
  const assigned = offered.length
    ? await db.select({ offeringId: teachingAssignments.subjectOfferingId, teacherId: teachers.id, teacherName: teachers.fullName })
      .from(teachingAssignments).innerJoin(teachers, eq(teachingAssignments.teacherId, teachers.id))
      .where(and(inArray(teachingAssignments.subjectOfferingId, offered.map((o) => o.offeringId)), eq(teachingAssignments.isActive, true)))
    : [];
  const teacherByOffering = new Map(assigned.map((a) => [a.offeringId, a]));

  return res.json({
    class: { sectionId, label: allowed.info.label, room: allowed.info.room },
    canEdit: allowed.canEdit,
    entries,
    subjects: offered.map((o) => ({
      subjectId: o.subjectId, code: o.code, name: o.name,
      teacherId: teacherByOffering.get(o.offeringId)?.teacherId ?? null, teacherName: teacherByOffering.get(o.offeringId)?.teacherName ?? null,
    })),
  });
});

const overlaps = (a: { startTime: string; endTime: string }, b: { startTime: string; endTime: string }) => a.startTime < b.endTime && b.startTime < a.endTime;

// Replaces the class's whole week in one go.
timetableRouter.put('/classes/:sectionId', requireAuthentication, requireRole('ADMIN', 'TEACHER'), async (req, res) => {
  const sectionId = String(req.params.sectionId);
  const allowed = await access(req.auth!.sub, req.auth!.role as 'ADMIN' | 'TEACHER', sectionId);
  if (!allowed) return res.status(404).json({ error: 'Class not found' });
  if (!allowed.canEdit) return res.status(403).json({ error: 'Only the class teacher, HOD or admin can edit this timetable' });

  const parsed = saveSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid timetable' });
  const entries = parsed.data.entries;

  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      if (entries[i]!.dayOfWeek === entries[j]!.dayOfWeek && overlaps(entries[i]!, entries[j]!)) {
        return res.status(400).json({ error: `Two periods overlap on ${DAYS[entries[i]!.dayOfWeek]} (${entries[i]!.startTime} and ${entries[j]!.startTime})` });
      }
    }
  }

  // Resolve subjects (must be offered to this class) and teachers (same college).
  const subjectIds = [...new Set(entries.map((e) => e.subjectId).filter((id): id is string => Boolean(id)))];
  const offeredSubjects = subjectIds.length
    ? await db.select({ id: subjects.id, name: subjects.name }).from(subjectOfferings).innerJoin(subjects, eq(subjectOfferings.subjectId, subjects.id))
      .where(and(eq(subjectOfferings.sectionId, sectionId), eq(subjectOfferings.isActive, true), inArray(subjects.id, subjectIds)))
    : [];
  const subjectName = new Map(offeredSubjects.map((s) => [s.id, s.name]));
  if (subjectIds.some((id) => !subjectName.has(id))) return res.status(400).json({ error: 'A subject is not offered to this class' });

  const teacherIds = [...new Set(entries.map((e) => e.teacherId).filter((id): id is string => Boolean(id)))];
  const teacherRows = teacherIds.length
    ? await db.select({ id: teachers.id, fullName: teachers.fullName }).from(teachers).innerJoin(users, eq(teachers.userId, users.id))
      .where(and(inArray(teachers.id, teacherIds), eq(users.collegeId, allowed.scope.collegeId), eq(teachers.isActive, true)))
    : [];
  const teacherName = new Map(teacherRows.map((t) => [t.id, t.fullName]));
  if (teacherIds.some((id) => !teacherName.has(id))) return res.status(400).json({ error: 'A teacher was not found in this college' });

  // A teacher cannot be in two classes at once.
  if (teacherIds.length) {
    const elsewhere = await db.select().from(timetableEntries)
      .where(and(inArray(timetableEntries.teacherId, teacherIds), eq(timetableEntries.isActive, true), ne(timetableEntries.sectionId, sectionId)));
    for (const entry of entries) {
      const clash = entry.teacherId && elsewhere.find((other) => other.teacherId === entry.teacherId && other.dayOfWeek === entry.dayOfWeek && overlaps(entry, other));
      if (clash) {
        return res.status(409).json({
          error: `${teacherName.get(entry.teacherId!)} already teaches ${clash.sectionName ?? 'another class'} on ${DAYS[entry.dayOfWeek]} ${clash.startTime}-${clash.endTime}`,
        });
      }
    }
  }

  await db.transaction(async (tx) => {
    await tx.delete(timetableEntries).where(eq(timetableEntries.sectionId, sectionId));
    await insertInBatches(timetableEntries, entries.map((entry) => ({
      id: randomUUID(),
      institutionId: allowed.scope.collegeId,
      sectionId,
      teacherId: entry.teacherId ?? null,
      dayOfWeek: entry.dayOfWeek,
      startTime: entry.startTime,
      endTime: entry.endTime,
      subject: entry.subjectId ? subjectName.get(entry.subjectId)! : entry.subject!,
      teacherName: entry.teacherId ? teacherName.get(entry.teacherId)! : '',
      room: entry.room || allowed.info.room || '',
      sectionName: allowed.info.label,
    })), (batch) => tx.insert(timetableEntries).values(batch));
    await tx.insert(auditLogs).values({
      id: randomUUID(), action: 'TIMETABLE_SAVED', collegeId: allowed.scope.collegeId,
      details: JSON.stringify({ sectionId, periods: entries.length, by: req.auth!.sub }),
    });
  });
  return res.json({ saved: entries.length });
});
