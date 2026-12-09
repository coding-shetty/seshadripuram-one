import { eq } from 'drizzle-orm';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/db';
import {
  academicYears, departments, enrollments, institutions, leaveRequests, programs, sections, semesters, students, teachers, users,
} from '../src/db/schema';
import { createApp } from '../src/index';
import { createAccessToken } from '../src/services/tokenService';
import { resetAllTables } from './helpers/cleanDb';

const app = createApp();
const auth = (sub: string, role: 'ADMIN' | 'TEACHER' | 'STUDENT') => `Bearer ${createAccessToken({ sub, role, institutionId: sub })}`;

beforeEach(async () => {
  await resetAllTables();
  await db.insert(institutions).values([{ id: 'col', code: 'SPC', name: 'Seshadripuram College' }, { id: 'oth', code: 'OTH', name: 'Other' }]);
  await db.insert(departments).values([
    { id: 'ca', institutionId: 'col', code: 'CA', name: 'Computer Applications' },
    { id: 'mgt', institutionId: 'col', code: 'MGT', name: 'Management' },
  ]);
  await db.insert(programs).values([
    { id: 'bca', departmentId: 'ca', code: 'BCA', name: 'BCA', level: 'UG', durationSemesters: 6 },
    { id: 'bba', departmentId: 'mgt', code: 'BBA', name: 'BBA', level: 'UG', durationSemesters: 6 },
  ]);
  await db.insert(academicYears).values({ id: 'ay', institutionId: 'col', label: '2026-27', startDate: '2026-06-01', endDate: '2027-05-31', isCurrent: true });
  await db.insert(semesters).values({ id: 'sem', academicYearId: 'ay', number: 3, label: 'Semester 3', isCurrent: true });

  for (const [id, role, college] of [['admin', 'ADMIN', 'col'], ['ct', 'TEACHER', 'col'], ['hod', 'TEACHER', 'col'], ['mgt-t', 'TEACHER', 'col'], ['far', 'TEACHER', 'oth']] as const) {
    await db.insert(users).values({ id, role, institutionId: `EMP-${id}`, collegeId: college, contactEmail: `${id}@c.test`, accountStatus: 'ACTIVE' });
    if (role === 'TEACHER') await db.insert(teachers).values({ id: `t-${id}`, userId: id, employeeId: `EMP-${id}`, fullName: `Teacher ${id}`, contactEmail: `${id}@c.test` });
  }
  await db.insert(sections).values([
    { id: 'bca-a', programId: 'bca', academicYearId: 'ay', semesterId: 'sem', name: 'A', classTeacherId: 't-ct' },
    { id: 'bca-b', programId: 'bca', academicYearId: 'ay', semesterId: 'sem', name: 'B' },
    { id: 'bba-a', programId: 'bba', academicYearId: 'ay', semesterId: 'sem', name: 'A', classTeacherId: 't-mgt-t' },
  ]);
  for (const [n, sec] of [['1', 'bca-a'], ['2', 'bca-b'], ['3', 'bba-a']] as const) {
    await db.insert(users).values({ id: `su${n}`, role: 'STUDENT', institutionId: `S${n}`, collegeId: 'col', contactEmail: `s${n}@c.test`, accountStatus: 'ACTIVE' });
    await db.insert(students).values({ id: `s${n}`, userId: `su${n}`, studentId: `S${n}`, fullName: `Student ${n}`, contactEmail: `s${n}@c.test` });
    await db.insert(enrollments).values({ id: `e${n}`, studentId: `s${n}`, sectionId: sec, academicYearId: 'ay', semesterId: 'sem' });
    await db.insert(leaveRequests).values({ id: `l${n}`, institutionId: 'col', studentId: `s${n}`, leaveType: 'MEDICAL', startDate: '2026-12-10', endDate: '2026-12-11', reason: 'Fever and rest' });
  }
});

const listIds = async (sub: string, role: 'ADMIN' | 'TEACHER') =>
  ((await request(app).get('/api/academic/section-leave-requests').set('Authorization', auth(sub, role)).expect(200)).body.leaveRequests as { id: string }[]).map((l) => l.id).sort();

const review = (sub: string, role: 'ADMIN' | 'TEACHER', id: string) =>
  request(app).patch(`/api/academic/leave-requests/${id}/review`).set('Authorization', auth(sub, role)).send({ status: 'APPROVED' });

describe('HOD assignment', () => {
  it('lets an admin set and clear the HOD, only with a teacher of the same college', async () => {
    await request(app).put('/api/admin/departments/ca/hod').set('Authorization', auth('admin', 'ADMIN')).send({ teacherId: 't-far' }).expect(404);
    await request(app).put('/api/admin/departments/ca/hod').set('Authorization', auth('admin', 'ADMIN')).send({ teacherId: 't-hod' }).expect(200);
    expect((await db.select().from(departments).where(eq(departments.id, 'ca')).get())!.hodTeacherId).toBe('t-hod');
    await request(app).put('/api/admin/departments/ca/hod').set('Authorization', auth('admin', 'ADMIN')).send({ teacherId: null }).expect(200);
    expect((await db.select().from(departments).where(eq(departments.id, 'ca')).get())!.hodTeacherId).toBeNull();
    await request(app).put('/api/admin/departments/ca/hod').set('Authorization', auth('ct', 'TEACHER')).send({ teacherId: 't-ct' }).expect(403);
  });

  it('refuses to make a teacher from another college a class teacher', async () => {
    await request(app).put('/api/admin/sections/bca-b/class-teacher').set('Authorization', auth('admin', 'ADMIN')).send({ teacherId: 't-far' }).expect(404);
  });
});

describe('leave approval scope', () => {
  beforeEach(async () => {
    await db.update(departments).set({ hodTeacherId: 't-hod' }).where(eq(departments.id, 'ca'));
  });

  it('shows the class teacher their class, the HOD the whole department and the admin everything', async () => {
    expect(await listIds('ct', 'TEACHER')).toEqual(['l1']);
    expect(await listIds('hod', 'TEACHER')).toEqual(['l1', 'l2']);
    expect(await listIds('mgt-t', 'TEACHER')).toEqual(['l3']);
    expect(await listIds('far', 'TEACHER')).toEqual([]);
    expect(await listIds('admin', 'ADMIN')).toEqual(['l1', 'l2', 'l3']);
  });

  it('lets the HOD approve when the class teacher is away, and records the role', async () => {
    const res = await review('hod', 'TEACHER', 'l1').expect(200);
    expect(res.body.reviewedAs).toBe('HOD');
    expect(res.body.leaveRequest.reviewedByTeacherId).toBe('t-hod');
    // Already decided: the class teacher cannot overwrite it.
    await review('ct', 'TEACHER', 'l1').expect(409);
  });

  it('blocks teachers outside the class and department', async () => {
    await review('ct', 'TEACHER', 'l2').expect(404);
    await review('mgt-t', 'TEACHER', 'l1').expect(404);
    await review('far', 'TEACHER', 'l1').expect(404);
    expect((await db.select().from(leaveRequests).where(eq(leaveRequests.id, 'l1')).get())!.status).toBe('PENDING');
  });

  it('lets the admin approve any class with no class teacher', async () => {
    const res = await review('admin', 'ADMIN', 'l2').expect(200);
    expect(res.body.reviewedAs).toBe('ADMIN');
  });
});
