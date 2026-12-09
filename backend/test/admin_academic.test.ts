import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/db';
import {
  academicYears, classGroupMembers, departments, enrollments, institutions, programs, sections, semesters, students,
  subjectOfferings, subjects, teachers, teachingAssignments, users,
} from '../src/db/schema';
import { createApp } from '../src/index';
import { createAccessToken } from '../src/services/tokenService';
import { resetAllTables } from './helpers/cleanDb';

const app = createApp();
const admin = `Bearer ${createAccessToken({ sub: 'admin', role: 'ADMIN', institutionId: 'admin' })}`;
const foreignAdmin = `Bearer ${createAccessToken({ sub: 'far-admin', role: 'ADMIN', institutionId: 'far-admin' })}`;
const teacherAuth = `Bearer ${createAccessToken({ sub: 'tu1', role: 'TEACHER', institutionId: 'tu1' })}`;

beforeEach(async () => {
  await resetAllTables();
  await db.insert(institutions).values([{ id: 'col', code: 'SPC', name: 'Seshadripuram College' }, { id: 'far', code: 'FAR', name: 'Far' }]);
  await db.insert(departments).values({ id: 'ca', institutionId: 'col', code: 'CA', name: 'Computer Applications' });
  await db.insert(programs).values({ id: 'bca', departmentId: 'ca', code: 'BCA', name: 'BCA', level: 'UG', durationSemesters: 6 });
  await db.insert(academicYears).values({ id: 'ay', institutionId: 'col', label: '2026-27', startDate: '2026-06-01', endDate: '2027-05-31', isCurrent: true });
  await db.insert(semesters).values([
    { id: 'sem1', academicYearId: 'ay', number: 1, label: 'Semester 1', isCurrent: true },
    { id: 'sem3', academicYearId: 'ay', number: 3, label: 'Semester 3', isCurrent: true },
  ]);
  await db.insert(sections).values([
    { id: '3a', programId: 'bca', academicYearId: 'ay', semesterId: 'sem3', name: 'A', room: 'N203', floor: 'BCA Block, 2nd Floor' },
    { id: '3b', programId: 'bca', academicYearId: 'ay', semesterId: 'sem3', name: 'B', room: '407' },
    { id: '1a', programId: 'bca', academicYearId: 'ay', semesterId: 'sem1', name: 'A', room: '401' },
  ]);
  for (const [id, role, college] of [['admin', 'ADMIN', 'col'], ['far-admin', 'ADMIN', 'far'], ['tu1', 'TEACHER', 'col'], ['tu2', 'TEACHER', 'col'], ['tfar', 'TEACHER', 'far']] as const) {
    await db.insert(users).values({ id, role, institutionId: `E-${id}`, collegeId: college, contactEmail: `${id}@c.test`, accountStatus: 'ACTIVE' });
    if (role === 'TEACHER') await db.insert(teachers).values({ id: `t-${id}`, userId: id, employeeId: `E-${id}`, fullName: `Teacher ${id}`, contactEmail: `${id}@c.test` });
  }
  for (const [n, review] of [['1', false], ['2', true]] as const) {
    await db.insert(users).values({ id: `su${n}`, role: 'STUDENT', institutionId: `S${n}`, collegeId: 'col', contactEmail: null });
    await db.insert(students).values({ id: `s${n}`, userId: `su${n}`, studentId: `S${n}`, fullName: `Student ${n}`, contactEmail: '' });
    await db.insert(enrollments).values({ id: `e${n}`, studentId: `s${n}`, sectionId: '3a', academicYearId: 'ay', semesterId: 'sem3', needsReview: review });
  }
});

describe('admin classes', () => {
  it('lists classes with rooms, counts and students to confirm', async () => {
    const res = await request(app).get('/api/admin/classes').set('Authorization', admin).expect(200);
    const a = res.body.classes.find((c: { sectionId: string }) => c.sectionId === '3a');
    expect(a).toMatchObject({ label: 'BCA · Sem 3 · A', room: 'N203', studentCount: 2, needsReviewCount: 1 });
    expect(res.body.departments[0]).toMatchObject({ code: 'CA', hodTeacherId: null });
    expect((await request(app).get('/api/admin/classes').set('Authorization', foreignAdmin).expect(200)).body.classes).toEqual([]);
    await request(app).get('/api/admin/classes').set('Authorization', teacherAuth).expect(403);
  });

  it('shows a class roster and hides other colleges\' classes', async () => {
    const res = await request(app).get('/api/admin/classes/3a').set('Authorization', admin).expect(200);
    expect(res.body.students.map((s: { studentNumber: string }) => s.studentNumber)).toEqual(['S1', 'S2']);
    expect(res.body.students[1]).toMatchObject({ needsReview: true, accountStatus: 'PRE_PROVISIONED' });
    await request(app).get('/api/admin/classes/3a').set('Authorization', foreignAdmin).expect(404);
  });
});

describe('subjects and teachers', () => {
  it('creates a subject, offers it to a class with a teacher, then swaps the teacher', async () => {
    const created = await request(app).post('/api/admin/subjects').set('Authorization', admin)
      .send({ departmentId: 'ca', code: 'bca301', name: 'Data Structures', credits: 4 }).expect(201);
    const subjectId = created.body.subject.id;
    expect(created.body.subject.code).toBe('BCA301');
    await request(app).post('/api/admin/subjects').set('Authorization', admin).send({ departmentId: 'ca', code: 'BCA301', name: 'Dup' }).expect(409);

    const offered = await request(app).post('/api/admin/classes/3a/subjects').set('Authorization', admin).send({ subjectId, teacherId: 't-tu1' }).expect(201);
    const offeringId = offered.body.offeringId;
    await request(app).post('/api/admin/classes/3a/subjects').set('Authorization', admin).send({ subjectId }).expect(409);
    const member = await db.select().from(classGroupMembers).where(and(eq(classGroupMembers.sectionId, '3a'), eq(classGroupMembers.teacherId, 't-tu1'))).get();
    expect(member?.role).toBe('SUBJECT_TEACHER');

    await request(app).put(`/api/admin/offerings/${offeringId}/teacher`).set('Authorization', admin).send({ teacherId: 't-tu2' }).expect(200);
    const detail = (await request(app).get('/api/admin/classes/3a').set('Authorization', admin).expect(200)).body;
    expect(detail.subjects).toEqual([expect.objectContaining({ code: 'BCA301', teacherId: 't-tu2', teacherName: 'Teacher tu2' })]);
    const active = await db.select().from(teachingAssignments).where(and(eq(teachingAssignments.subjectOfferingId, offeringId), eq(teachingAssignments.isActive, true)));
    expect(active.map((a) => a.teacherId)).toEqual(['t-tu2']);
  });

  it('refuses teachers and subjects from another college', async () => {
    await db.insert(departments).values({ id: 'far-d', institutionId: 'far', code: 'X', name: 'X' });
    await db.insert(subjects).values({ id: 'far-sub', departmentId: 'far-d', code: 'X1', name: 'X1' });
    await db.insert(subjects).values({ id: 'sub', departmentId: 'ca', code: 'BCA302', name: 'OS' });
    await request(app).post('/api/admin/classes/3a/subjects').set('Authorization', admin).send({ subjectId: 'far-sub' }).expect(404);
    await request(app).post('/api/admin/classes/3a/subjects').set('Authorization', admin).send({ subjectId: 'sub', teacherId: 't-tfar' }).expect(404);
    await request(app).post('/api/admin/subjects').set('Authorization', admin).send({ departmentId: 'far-d', code: 'Y1', name: 'Y subject' }).expect(404);
  });

  it('removes a subject from a class without deleting history', async () => {
    await db.insert(subjects).values({ id: 'sub', departmentId: 'ca', code: 'BCA302', name: 'OS' });
    const { offeringId } = (await request(app).post('/api/admin/classes/3a/subjects').set('Authorization', admin).send({ subjectId: 'sub', teacherId: 't-tu1' }).expect(201)).body;
    await request(app).delete(`/api/admin/offerings/${offeringId}`).set('Authorization', admin).expect(204);
    expect((await db.select().from(subjectOfferings).where(eq(subjectOfferings.id, offeringId)).get())!.isActive).toBe(false);
    // It can be offered again later.
    await request(app).post('/api/admin/classes/3a/subjects').set('Authorization', admin).send({ subjectId: 'sub' }).expect(201);
  });

  it('updates and deactivates a teacher', async () => {
    await request(app).patch('/api/admin/teachers/t-tu1').set('Authorization', admin).send({ designation: 'Assistant Professor' }).expect(200);
    await request(app).patch('/api/admin/teachers/t-tu1').set('Authorization', admin).send({ isActive: false }).expect(200);
    expect((await db.select().from(teachers).where(eq(teachers.id, 't-tu1')).get())).toMatchObject({ designation: 'Assistant Professor', isActive: false });
    await request(app).patch('/api/admin/teachers/t-tfar').set('Authorization', admin).send({ isActive: false }).expect(404);
  });
});

describe('moving students', () => {
  it('moves a student to another class and clears the review flag', async () => {
    await request(app).put('/api/admin/students/s2/class').set('Authorization', admin).send({ sectionId: '3b' }).expect(200);
    const enrollment = await db.select().from(enrollments).where(eq(enrollments.studentId, 's2')).get();
    expect(enrollment).toMatchObject({ sectionId: '3b', semesterId: 'sem3', needsReview: false, status: 'ACTIVE' });
    expect((await db.select().from(enrollments).where(eq(enrollments.studentId, 's2'))).length).toBe(1);
  });

  it('confirms a student\'s class without moving them', async () => {
    await request(app).post('/api/admin/students/s2/confirm-class').set('Authorization', admin).expect(200);
    expect((await db.select().from(enrollments).where(eq(enrollments.studentId, 's2')).get())!.needsReview).toBe(false);
  });

  it('cannot move students across colleges', async () => {
    await request(app).put('/api/admin/students/s1/class').set('Authorization', foreignAdmin).send({ sectionId: '3b' }).expect(404);
  });
});
