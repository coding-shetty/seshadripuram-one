import { Router } from 'express';
import { and, desc, eq, isNull, or } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { db } from '../db';
import {
  departments,
  sections,
  subjectOfferings,
  subjectResources,
  subjects,
  teachers,
  teachingAssignments,
  users,
} from '../db/schema';
import { requireAuthentication, requireRole } from '../middleware/auth';
import type { AppRole } from '../services/tokenService';
import { resolveCallerAcademicContext } from './academic';

export const resourcesRouter = Router();

function getParam(param: unknown): string {
  return typeof param === 'string' ? param.trim() : '';
}

/** Subject plus the college that owns it (subject -> department -> institution). */
async function getSubjectWithCollege(subjectId: string) {
  return db
    .select({ id: subjects.id, code: subjects.code, name: subjects.name, credits: subjects.credits, collegeId: departments.institutionId })
    .from(subjects)
    .innerJoin(departments, eq(subjects.departmentId, departments.id))
    .where(eq(subjects.id, subjectId))
    .get();
}

/** The caller's college and (for students) their current section. Explicit membership wins. */
async function getCallerScope(userId: string, role: AppRole) {
  const ctx = await resolveCallerAcademicContext(userId, role);
  if (ctx.institutionId) return { collegeId: ctx.institutionId, sectionId: ctx.sectionId };
  const account = await db.select({ collegeId: users.collegeId }).from(users).where(eq(users.id, userId)).get();
  return { collegeId: account?.collegeId ?? null, sectionId: null };
}

async function getTeacherForUser(userId: string) {
  return db.select().from(teachers).where(eq(teachers.userId, userId)).get();
}

/** A teacher may manage a subject they are assigned to teach, or one offered to a section they are class teacher of. */
async function teacherTeachesSubject(teacherId: string, subjectId: string): Promise<boolean> {
  const assigned = await db
    .select({ id: teachingAssignments.id })
    .from(teachingAssignments)
    .innerJoin(subjectOfferings, eq(teachingAssignments.subjectOfferingId, subjectOfferings.id))
    .where(and(
      eq(teachingAssignments.teacherId, teacherId), eq(teachingAssignments.isActive, true),
      eq(subjectOfferings.subjectId, subjectId), eq(subjectOfferings.isActive, true),
    ))
    .get();
  if (assigned) return true;
  const classTeacherOf = await db
    .select({ id: sections.id })
    .from(sections)
    .innerJoin(subjectOfferings, eq(subjectOfferings.sectionId, sections.id))
    .where(and(eq(sections.classTeacherId, teacherId), eq(subjectOfferings.subjectId, subjectId), eq(subjectOfferings.isActive, true)))
    .get();
  return Boolean(classTeacherOf);
}

/** First active teacher assigned to the subject within the given college (used to attribute admin uploads). */
async function findSubjectTeacher(subjectId: string, collegeId: string): Promise<string | null> {
  const row = await db
    .select({ teacherId: teachingAssignments.teacherId })
    .from(teachingAssignments)
    .innerJoin(subjectOfferings, eq(teachingAssignments.subjectOfferingId, subjectOfferings.id))
    .innerJoin(subjects, eq(subjectOfferings.subjectId, subjects.id))
    .innerJoin(departments, eq(subjects.departmentId, departments.id))
    .innerJoin(teachers, eq(teachingAssignments.teacherId, teachers.id))
    .where(and(
      eq(subjectOfferings.subjectId, subjectId), eq(subjectOfferings.isActive, true),
      eq(teachingAssignments.isActive, true), eq(teachers.isActive, true),
      eq(departments.institutionId, collegeId),
    ))
    .get();
  return row?.teacherId ?? null;
}

const OUT_OF_SCOPE = { error: 'You do not have access to this subject' };

// 1. List Resources for a Subject
resourcesRouter.get('/subjects/:subjectId', requireAuthentication, async (req, res) => {
  const subjectId = getParam(req.params.subjectId);
  if (!subjectId) return res.status(400).json({ error: 'Subject ID is required' });

  const { unit, type } = req.query;

  const subject = await getSubjectWithCollege(subjectId);
  if (!subject) return res.status(404).json({ error: 'Subject not found' });

  const scope = await getCallerScope(req.auth!.sub, req.auth!.role);
  if (!scope.collegeId || scope.collegeId !== subject.collegeId) return res.status(403).json(OUT_OF_SCOPE);

  const conditions = [eq(subjectResources.subjectId, subjectId)];
  if (req.auth!.role === 'STUDENT') {
    // Students only see subjects offered to their own class, and only material for that class (or all classes).
    const offered = scope.sectionId && await db.select({ id: subjectOfferings.id }).from(subjectOfferings).where(and(
      eq(subjectOfferings.subjectId, subjectId), eq(subjectOfferings.sectionId, scope.sectionId), eq(subjectOfferings.isActive, true),
    )).get();
    if (!offered) return res.status(403).json(OUT_OF_SCOPE);
    conditions.push(or(isNull(subjectResources.sectionId), eq(subjectResources.sectionId, scope.sectionId!))!);
  }

  if (unit && !Number.isNaN(Number(unit))) {
    conditions.push(eq(subjectResources.unitNumber, Number(unit)));
  }
  if (type && typeof type === 'string') {
    conditions.push(eq(subjectResources.resourceType, type));
  }

  const resourceList = await db
    .select({
      id: subjectResources.id,
      institutionId: subjectResources.institutionId,
      subjectId: subjectResources.subjectId,
      sectionId: subjectResources.sectionId,
      uploadedByTeacherId: subjectResources.uploadedByTeacherId,
      title: subjectResources.title,
      description: subjectResources.description,
      resourceType: subjectResources.resourceType,
      unitNumber: subjectResources.unitNumber,
      fileUrl: subjectResources.fileUrl,
      fileName: subjectResources.fileName,
      fileSize: subjectResources.fileSize,
      createdAt: subjectResources.createdAt,
      teacherName: teachers.fullName,
    })
    .from(subjectResources)
    .innerJoin(teachers, eq(subjectResources.uploadedByTeacherId, teachers.id))
    .where(and(...conditions))
    .orderBy(subjectResources.unitNumber, desc(subjectResources.createdAt));

  return res.json({
    subject: {
      id: subject.id,
      code: subject.code,
      name: subject.name,
      credits: subject.credits,
    },
    resources: resourceList,
  });
});

// 2. Create/Upload a Resource
const createResourceSchema = z.object({
  title: z.string().trim().min(2, 'Resource title is required'),
  description: z.string().trim().optional(),
  resourceType: z.enum(['NOTES', 'SYLLABUS', 'QUESTION_BANK', 'SLIDES', 'OTHER']),
  unitNumber: z.number().int().min(1).max(10).optional().nullable(),
  fileUrl: z.string().trim().url('Valid file URL is required').max(2048)
    .refine((value) => /^https?:\/\//i.test(value), 'File link must start with http:// or https://'),
  fileName: z.string().trim().min(1, 'File name is required'),
  fileSize: z.string().trim().optional(),
  sectionId: z.string().trim().optional().nullable(),
});

resourcesRouter.post('/subjects/:subjectId', requireAuthentication, requireRole('TEACHER', 'ADMIN'), async (req, res) => {
  const subjectId = getParam(req.params.subjectId);
  if (!subjectId) return res.status(400).json({ error: 'Subject ID is required' });

  const subject = await getSubjectWithCollege(subjectId);
  if (!subject) return res.status(404).json({ error: 'Subject not found' });

  const scope = await getCallerScope(req.auth!.sub, req.auth!.role);
  if (!scope.collegeId || scope.collegeId !== subject.collegeId) return res.status(403).json(OUT_OF_SCOPE);

  const parseResult = createResourceSchema.safeParse(req.body);
  if (!parseResult.success) {
    return res.status(400).json({ error: parseResult.error.issues[0]?.message ?? 'Invalid resource details' });
  }

  const { title, description, resourceType, unitNumber, fileUrl, fileName, fileSize, sectionId } = parseResult.data;

  if (sectionId) {
    const offeredToSection = await db.select({ id: subjectOfferings.id }).from(subjectOfferings).where(and(
      eq(subjectOfferings.subjectId, subjectId), eq(subjectOfferings.sectionId, sectionId), eq(subjectOfferings.isActive, true),
    )).get();
    if (!offeredToSection) return res.status(400).json({ error: 'This subject is not offered to that class' });
  }

  let teacherId = '';
  if (req.auth!.role === 'TEACHER') {
    const teacher = await getTeacherForUser(req.auth!.sub);
    if (!teacher?.isActive) return res.status(403).json({ error: 'Teacher record not found for user' });
    if (!(await teacherTeachesSubject(teacher.id, subjectId))) {
      return res.status(403).json({ error: 'You can only upload material for subjects you teach' });
    }
    teacherId = teacher.id;
  } else {
    // Admin uploads are credited to a teacher who actually teaches this subject in this college.
    teacherId = (await findSubjectTeacher(subjectId, subject.collegeId)) ?? '';
    if (!teacherId) return res.status(400).json({ error: 'Assign a teacher to this subject before uploading material' });
  }

  const resourceId = randomUUID();
  await db.insert(subjectResources).values({
    id: resourceId,
    institutionId: subject.collegeId,
    subjectId,
    sectionId: sectionId ?? null,
    uploadedByTeacherId: teacherId,
    title,
    description: description ?? null,
    resourceType,
    unitNumber: unitNumber ?? null,
    fileUrl,
    fileName,
    fileSize: fileSize ?? 'PDF Document',
  });

  return res.status(201).json({
    message: 'Resource uploaded successfully',
    resource: {
      id: resourceId,
      subjectId,
      title,
      resourceType,
      unitNumber,
      fileUrl,
      fileName,
      fileSize,
      createdAt: new Date().toISOString(),
    },
  });
});

// 3. Delete a Resource
resourcesRouter.delete('/:resourceId', requireAuthentication, requireRole('TEACHER', 'ADMIN'), async (req, res) => {
  const resourceId = getParam(req.params.resourceId);
  if (!resourceId) return res.status(400).json({ error: 'Resource ID is required' });

  const resource = await db.select().from(subjectResources).where(eq(subjectResources.id, resourceId)).get();
  if (!resource) return res.status(404).json({ error: 'Resource not found' });

  const resourceCollegeId = resource.institutionId ?? (await getSubjectWithCollege(resource.subjectId))?.collegeId ?? null;
  const scope = await getCallerScope(req.auth!.sub, req.auth!.role);
  if (!scope.collegeId || scope.collegeId !== resourceCollegeId) {
    return res.status(403).json({ error: 'You are not authorized to delete this resource' });
  }

  if (req.auth!.role === 'TEACHER') {
    const teacher = await getTeacherForUser(req.auth!.sub);
    if (!teacher || teacher.id !== resource.uploadedByTeacherId) {
      return res.status(403).json({ error: 'You are not authorized to delete this resource' });
    }
  }

  await db.delete(subjectResources).where(eq(subjectResources.id, resourceId));
  return res.json({ message: 'Resource deleted successfully' });
});
