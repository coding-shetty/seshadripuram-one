import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { db } from '../src/db';
import {
  academicYears, departments, enrollments, institutions, programs, sections, semesters,
  students, subjectOfferings, subjectResources, subjects, teachers, teachingAssignments, users,
} from '../src/db/schema';
import { createApp } from '../src';
import { createAccessToken } from '../src/services/tokenService';
import { assertSafeCleanup } from './helpers/cleanDb';

const app = createApp();

interface College {
  instId: string;
  subjectId: string;          // offered to the section, taught by `teacher`
  unofferedSubjectId: string; // same college, not offered to the student's section
  teacherToken: string;
  teacherId: string;
  otherTeacherToken: string;  // same college, does not teach the subject
  studentToken: string;
  adminToken: string;
}

async function buildCollege(p: string): Promise<College> {
  const instId = `${p}-inst`;
  await db.insert(institutions).values({ id: instId, name: `${p} College`, code: `${p}-CODE`, city: 'Bengaluru', isActive: true });
  await db.insert(departments).values({ id: `${p}-dept`, institutionId: instId, code: 'CS', name: 'CS', isActive: true });
  await db.insert(programs).values({ id: `${p}-prog`, departmentId: `${p}-dept`, code: 'BCA', name: 'BCA', level: 'UG', durationSemesters: 6, isActive: true });
  await db.insert(academicYears).values({ id: `${p}-ay`, institutionId: instId, label: '2026-2027', startDate: '2026-08-01', endDate: '2027-05-31', isCurrent: true });
  await db.insert(semesters).values({ id: `${p}-sem`, academicYearId: `${p}-ay`, number: 4, label: 'Sem 4', isCurrent: true });
  await db.insert(sections).values({ id: `${p}-sec`, programId: `${p}-prog`, academicYearId: `${p}-ay`, semesterId: `${p}-sem`, name: 'BCA 4A', capacity: 60, isActive: true });
  await db.insert(subjects).values([
    { id: `${p}-sub`, departmentId: `${p}-dept`, code: 'BCA401', name: 'Web Dev', credits: 4, isActive: true },
    { id: `${p}-sub2`, departmentId: `${p}-dept`, code: 'BCA402', name: 'Networks', credits: 4, isActive: true },
  ]);
  await db.insert(subjectOfferings).values({ id: `${p}-off`, subjectId: `${p}-sub`, sectionId: `${p}-sec`, semesterId: `${p}-sem`, isActive: true });

  const mkUser = async (id: string, loginId: string, role: 'ADMIN' | 'TEACHER' | 'STUDENT') => {
    await db.insert(users).values({ id, institutionId: loginId, role, collegeId: instId, accountStatus: 'ACTIVE', contactEmail: `${loginId}@example.test`, isActive: true });
    return createAccessToken({ sub: id, role, institutionId: loginId });
  };

  const adminToken = await mkUser(`${p}-admin-u`, `${p}-ADM`, 'ADMIN');
  const teacherToken = await mkUser(`${p}-t1-u`, `${p}-T1`, 'TEACHER');
  await db.insert(teachers).values({ id: `${p}-t1`, userId: `${p}-t1-u`, employeeId: `${p}-T1`, fullName: `${p} Teacher One`, contactEmail: `${p}-T1@example.test`, isActive: true });
  await db.insert(teachingAssignments).values({ id: `${p}-ta`, teacherId: `${p}-t1`, subjectOfferingId: `${p}-off`, isActive: true });
  const otherTeacherToken = await mkUser(`${p}-t2-u`, `${p}-T2`, 'TEACHER');
  await db.insert(teachers).values({ id: `${p}-t2`, userId: `${p}-t2-u`, employeeId: `${p}-T2`, fullName: `${p} Teacher Two`, contactEmail: `${p}-T2@example.test`, isActive: true });
  const studentToken = await mkUser(`${p}-s-u`, `${p}-S1`, 'STUDENT');
  await db.insert(students).values({ id: `${p}-s`, userId: `${p}-s-u`, studentId: `${p}-S1`, fullName: `${p} Student`, contactEmail: `${p}-S1@example.test`, isActive: true });
  await db.insert(enrollments).values({ id: `${p}-enr`, studentId: `${p}-s`, sectionId: `${p}-sec`, academicYearId: `${p}-ay`, semesterId: `${p}-sem`, status: 'ACTIVE' });

  return {
    instId, subjectId: `${p}-sub`, unofferedSubjectId: `${p}-sub2`, teacherId: `${p}-t1`,
    teacherToken, otherTeacherToken, studentToken, adminToken,
  };
}

const upload = (subjectId: string, token: string, extra: Record<string, unknown> = {}) =>
  request(app).post(`/api/resources/subjects/${subjectId}`).set('Authorization', `Bearer ${token}`).send({
    title: 'Unit 1 notes', resourceType: 'NOTES', unitNumber: 1,
    fileUrl: 'https://drive.google.com/file/d/abc/view', fileName: 'u1.pdf', ...extra,
  });

let a: College;
let b: College;

beforeEach(async () => {
  assertSafeCleanup();
  await db.delete(subjectResources);
  await db.delete(teachingAssignments);
  await db.delete(enrollments);
  await db.delete(subjectOfferings);
  await db.delete(subjects);
  await db.delete(students);
  await db.delete(teachers);
  await db.delete(users);
  await db.delete(sections);
  await db.delete(semesters);
  await db.delete(academicYears);
  await db.delete(programs);
  await db.delete(departments);
  await db.delete(institutions);
  a = await buildCollege('A');
  b = await buildCollege('B');
});

describe('study materials access control', () => {
  it('lets the assigned teacher upload, scoped to their college', async () => {
    const res = await upload(a.subjectId, a.teacherToken);
    expect(res.status).toBe(201);
    const row = await db.select().from(subjectResources).where(eq(subjectResources.id, res.body.resource.id)).get();
    expect(row?.institutionId).toBe(a.instId);
    expect(row?.uploadedByTeacherId).toBe(a.teacherId);
  });

  it('blocks a teacher who does not teach the subject, and any teacher from another college', async () => {
    expect((await upload(a.subjectId, a.otherTeacherToken)).status).toBe(403);
    expect((await upload(a.subjectId, b.teacherToken)).status).toBe(403);
  });

  it('rejects non-web links such as javascript:', async () => {
    expect((await upload(a.subjectId, a.teacherToken, { fileUrl: 'javascript:alert(1)' })).status).toBe(400);
  });

  it('attributes an admin upload to the subject teacher, never to another college', async () => {
    const res = await upload(a.subjectId, a.adminToken);
    expect(res.status).toBe(201);
    const row = await db.select().from(subjectResources).where(eq(subjectResources.id, res.body.resource.id)).get();
    expect(row?.uploadedByTeacherId).toBe(a.teacherId);
    expect((await upload(a.subjectId, b.adminToken)).status).toBe(403);
  });

  it('asks an admin to assign a teacher first when nobody teaches the subject', async () => {
    expect((await upload(a.unofferedSubjectId, a.adminToken)).status).toBe(400);
  });

  it('lets students read only subjects offered to their own class', async () => {
    await upload(a.subjectId, a.teacherToken);
    const own = await request(app).get(`/api/resources/subjects/${a.subjectId}`).set('Authorization', `Bearer ${a.studentToken}`);
    expect(own.status).toBe(200);
    expect(own.body.resources).toHaveLength(1);

    const notOffered = await request(app).get(`/api/resources/subjects/${a.unofferedSubjectId}`).set('Authorization', `Bearer ${a.studentToken}`);
    expect(notOffered.status).toBe(403);
    const otherCollege = await request(app).get(`/api/resources/subjects/${a.subjectId}`).set('Authorization', `Bearer ${b.studentToken}`);
    expect(otherCollege.status).toBe(403);
  });

  it('blocks other-college teachers and admins from reading or deleting', async () => {
    const created = await upload(a.subjectId, a.teacherToken);
    const id = created.body.resource.id as string;
    expect((await request(app).get(`/api/resources/subjects/${a.subjectId}`).set('Authorization', `Bearer ${b.teacherToken}`)).status).toBe(403);
    expect((await request(app).delete(`/api/resources/${id}`).set('Authorization', `Bearer ${b.adminToken}`)).status).toBe(403);
    expect((await request(app).delete(`/api/resources/${id}`).set('Authorization', `Bearer ${a.otherTeacherToken}`)).status).toBe(403);
    expect((await request(app).delete(`/api/resources/${id}`).set('Authorization', `Bearer ${a.adminToken}`)).status).toBe(200);
  });
});
