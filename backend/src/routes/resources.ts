import { Router } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { db } from '../db';
import {
  subjectResources,
  subjects,
  teachers,
} from '../db/schema';
import { requireAuthentication, requireRole } from '../middleware/auth';

export const resourcesRouter = Router();

function getParam(param: unknown): string {
  return typeof param === 'string' ? param.trim() : '';
}

// 1. List Resources for a Subject
resourcesRouter.get('/subjects/:subjectId', requireAuthentication, async (req, res) => {
  const subjectId = getParam(req.params.subjectId);
  if (!subjectId) return res.status(400).json({ error: 'Subject ID is required' });

  const { unit, type } = req.query;

  const subject = await db.select().from(subjects).where(eq(subjects.id, subjectId)).get();
  if (!subject) return res.status(404).json({ error: 'Subject not found' });

  // Optional filters
  const conditions = [eq(subjectResources.subjectId, subjectId)];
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
  fileUrl: z.string().trim().url('Valid file URL is required'),
  fileName: z.string().trim().min(1, 'File name is required'),
  fileSize: z.string().trim().optional(),
  sectionId: z.string().trim().optional().nullable(),
});

resourcesRouter.post('/subjects/:subjectId', requireAuthentication, requireRole('TEACHER', 'ADMIN'), async (req, res) => {
  const subjectId = getParam(req.params.subjectId);
  if (!subjectId) return res.status(400).json({ error: 'Subject ID is required' });

  const subject = await db.select().from(subjects).where(eq(subjects.id, subjectId)).get();
  if (!subject) return res.status(404).json({ error: 'Subject not found' });

  const parseResult = createResourceSchema.safeParse(req.body);
  if (!parseResult.success) {
    return res.status(400).json({ error: parseResult.error.issues[0]?.message ?? 'Invalid resource details' });
  }

  const { title, description, resourceType, unitNumber, fileUrl, fileName, fileSize, sectionId } = parseResult.data;

  // Resolve teacher profile
  let teacherId = '';
  if (req.auth!.role === 'TEACHER') {
    const teacher = await db.select().from(teachers).where(eq(teachers.userId, req.auth!.sub)).get();
    if (!teacher) return res.status(403).json({ error: 'Teacher record not found for user' });
    teacherId = teacher.id;
  } else if (req.auth!.role === 'ADMIN') {
    // If admin is uploading, associate with first active faculty or find teacher
    const firstTeacher = await db.select().from(teachers).where(eq(teachers.isActive, true)).limit(1).get();
    teacherId = firstTeacher?.id ?? '';
    if (!teacherId) return res.status(400).json({ error: 'No active teacher profile found to attribute upload' });
  }

  const resourceId = randomUUID();
  await db.insert(subjectResources).values({
    id: resourceId,
    institutionId: null,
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

  if (req.auth!.role === 'TEACHER') {
    const teacher = await db.select().from(teachers).where(eq(teachers.userId, req.auth!.sub)).get();
    if (!teacher || teacher.id !== resource.uploadedByTeacherId) {
      return res.status(403).json({ error: 'You are not authorized to delete this resource' });
    }
  }

  await db.delete(subjectResources).where(eq(subjectResources.id, resourceId));
  return res.json({ message: 'Resource deleted successfully' });
});
