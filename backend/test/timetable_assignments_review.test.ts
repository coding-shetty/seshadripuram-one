import { eq } from 'drizzle-orm';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/db';
import {
  academicYears, attendanceRecords, departments, enrollments, institutions, programs, sections, semesters, studentMarks, students,
  subjectOfferings, subjects, teachers, teachingAssignments, timetableEntries, users,
} from '../src/db/schema';
import { createApp } from '../src/index';
import { createAccessToken } from '../src/services/tokenService';
import { resetAllTables } from './helpers/cleanDb';

const app = createApp();
const auth = (sub: string, role: 'ADMIN' | 'TEACHER' | 'STUDENT') => `Bearer ${createAccessToken({ sub, role, institutionId: sub })}`;
const admin = auth('admin', 'ADMIN');
const classTeacher = auth('ct', 'TEACHER');
const subjectTeacher = auth('st', 'TEACHER');
const outsider = auth('out', 'TEACHER');

beforeEach(async () => {
  await resetAllTables();
  await db.insert(institutions).values({ id: 'col', code: 'SPC', name: 'Seshadripuram College' });
  await db.insert(departments).values({ id: 'ca', institutionId: 'col', code: 'CA', name: 'CA' });
  await db.insert(programs).values({ id: 'bca', departmentId: 'ca', code: 'BCA', name: 'BCA', level: 'UG', durationSemesters: 6 });
  await db.insert(academicYears).values({ id: 'ay', institutionId: 'col', label: '2026-27', startDate: '2026-06-01', endDate: '2027-05-31', isCurrent: true });
  await db.insert(semesters).values({ id: 'sem', academicYearId: 'ay', number: 3, label: 'Semester 3', isCurrent: true });
  for (const [id, role] of [['admin', 'ADMIN'], ['ct', 'TEACHER'], ['st', 'TEACHER'], ['out', 'TEACHER']] as const) {
    await db.insert(users).values({ id, role, institutionId: `E-${id}`, collegeId: 'col', contactEmail: `${id}@c.test`, accountStatus: 'ACTIVE' });
    if (role === 'TEACHER') await db.insert(teachers).values({ id: `t-${id}`, userId: id, employeeId: `E-${id}`, fullName: `Teacher ${id}`, contactEmail: `${id}@c.test` });
  }
  await db.insert(sections).values([
    { id: 'a', programId: 'bca', academicYearId: 'ay', semesterId: 'sem', name: 'A', room: 'N203', classTeacherId: 't-ct' },
    { id: 'b', programId: 'bca', academicYearId: 'ay', semesterId: 'sem', name: 'B', room: '407' },
  ]);
  await db.insert(subjects).values({ id: 'ds', departmentId: 'ca', code: 'BCA301', name: 'Data Structures' });
  await db.insert(subjectOfferings).values([
    { id: 'off-a', subjectId: 'ds', sectionId: 'a', semesterId: 'sem' },
    { id: 'off-b', subjectId: 'ds', sectionId: 'b', semesterId: 'sem' },
  ]);
  await db.insert(teachingAssignments).values([
    { id: 'ta-a', teacherId: 't-st', subjectOfferingId: 'off-a' },
    { id: 'ta-b', teacherId: 't-st', subjectOfferingId: 'off-b' },
  ]);
  for (const n of ['1', '2']) {
    await db.insert(users).values({ id: `su${n}`, role: 'STUDENT', institutionId: `S${n}`, collegeId: 'col', contactEmail: `s${n}@c.test`, accountStatus: 'ACTIVE' });
    await db.insert(students).values({ id: `s${n}`, userId: `su${n}`, studentId: `S${n}`, fullName: `Student ${n}`, contactEmail: `s${n}@c.test` });
    await db.insert(enrollments).values({ id: `e${n}`, studentId: `s${n}`, sectionId: 'a', academicYearId: 'ay', semesterId: 'sem' });
  }
});

const week = [
  { dayOfWeek: 1, startTime: '09:00', endTime: '10:00', subjectId: 'ds', teacherId: 't-st' },
  { dayOfWeek: 1, startTime: '10:00', endTime: '11:00', subject: 'Library' },
];

describe('timetable editor', () => {
  it('lets the class teacher save the week, which students then see', async () => {
    await request(app).put('/api/timetable/classes/a').set('Authorization', classTeacher).send({ entries: week }).expect(200);
    const view = await request(app).get('/api/timetable/classes/a').set('Authorization', classTeacher).expect(200);
    expect(view.body.canEdit).toBe(true);
    expect(view.body.entries).toHaveLength(2);
    expect(view.body.entries[0]).toMatchObject({ subject: 'Data Structures', teacherName: 'Teacher st', room: 'N203' });
    expect(view.body.subjects[0]).toMatchObject({ code: 'BCA301', teacherId: 't-st' });

    const student = await request(app).get('/api/academic/timetable').set('Authorization', auth('su1', 'STUDENT')).expect(200);
    expect(student.body.timetable.map((e: { subject: string }) => e.subject)).toEqual(['Data Structures', 'Library']);
  });

  it('lists the classes a teacher can edit', async () => {
    const mine = await request(app).get('/api/timetable/my-classes').set('Authorization', classTeacher).expect(200);
    expect(mine.body.classes).toEqual([expect.objectContaining({ sectionId: 'a', label: 'BCA · Sem 3 · A', isClassTeacher: true })]);
    expect((await request(app).get('/api/timetable/my-classes').set('Authorization', subjectTeacher).expect(200)).body.classes).toEqual([]);
  });

  it('replaces the week rather than appending', async () => {
    await request(app).put('/api/timetable/classes/a').set('Authorization', admin).send({ entries: week }).expect(200);
    await request(app).put('/api/timetable/classes/a').set('Authorization', admin).send({ entries: [week[1]] }).expect(200);
    expect((await db.select().from(timetableEntries).where(eq(timetableEntries.sectionId, 'a'))).length).toBe(1);
  });

  it('lets subject teachers view but not edit, and hides the class from outsiders', async () => {
    const view = await request(app).get('/api/timetable/classes/a').set('Authorization', subjectTeacher).expect(200);
    expect(view.body.canEdit).toBe(false);
    await request(app).put('/api/timetable/classes/a').set('Authorization', subjectTeacher).send({ entries: week }).expect(403);
    await request(app).get('/api/timetable/classes/a').set('Authorization', outsider).expect(404);
  });

  it('rejects overlapping periods and teacher double-booking', async () => {
    const overlap = [week[0], { ...week[1], startTime: '09:30' }];
    await request(app).put('/api/timetable/classes/a').set('Authorization', admin).send({ entries: overlap }).expect(400);
    await request(app).put('/api/timetable/classes/a').set('Authorization', admin).send({ entries: [week[0]] }).expect(200);
    const clash = await request(app).put('/api/timetable/classes/b').set('Authorization', admin)
      .send({ entries: [{ dayOfWeek: 1, startTime: '09:30', endTime: '10:30', subjectId: 'ds', teacherId: 't-st' }] }).expect(409);
    expect(clash.body.error).toContain('already teaches');
  });

  it('only accepts subjects offered to the class', async () => {
    await db.insert(subjects).values({ id: 'os', departmentId: 'ca', code: 'BCA302', name: 'OS' });
    await request(app).put('/api/timetable/classes/a').set('Authorization', admin)
      .send({ entries: [{ dayOfWeek: 2, startTime: '09:00', endTime: '10:00', subjectId: 'os' }] }).expect(400);
  });
});

describe('assignments', () => {
  it('teacher posts an assignment with a due date; student sees it and later the marks', async () => {
    const created = await request(app).post('/api/academic/sections/a/assessments').set('Authorization', subjectTeacher).send({
      title: 'Linked list programs', assessmentType: 'ASSIGNMENT', subjectId: 'ds', maxMarks: 10, date: '2026-12-01',
      dueDate: '2099-12-15', description: 'Write 5 programs',
    }).expect(201);

    let mine = (await request(app).get('/api/academic/my-assignments').set('Authorization', auth('su1', 'STUDENT')).expect(200)).body.assignments;
    expect(mine).toEqual([expect.objectContaining({ title: 'Linked list programs', dueDate: '2099-12-15', description: 'Write 5 programs', state: 'DUE', subjectCode: 'BCA301' })]);

    await db.insert(studentMarks).values({ id: 'm1', assessmentId: created.body.assessmentId, studentId: 's1', marksObtained: 8 });
    mine = (await request(app).get('/api/academic/my-assignments').set('Authorization', auth('su1', 'STUDENT')).expect(200)).body.assignments;
    expect(mine[0]).toMatchObject({ state: 'GRADED', marksObtained: 8 });
  });

  it('defaults the due date and does not list other assessment types', async () => {
    await request(app).post('/api/academic/sections/a/assessments').set('Authorization', subjectTeacher)
      .send({ title: 'Old work', assessmentType: 'ASSIGNMENT', subjectId: 'ds', maxMarks: 10, date: '2020-01-01' }).expect(201);
    await request(app).post('/api/academic/sections/a/assessments').set('Authorization', subjectTeacher)
      .send({ title: 'IA 1', assessmentType: 'IA1', subjectId: 'ds', maxMarks: 25, date: '2026-12-01' }).expect(201);
    const mine = (await request(app).get('/api/academic/my-assignments').set('Authorization', auth('su2', 'STUDENT')).expect(200)).body.assignments;
    expect(mine).toEqual([expect.objectContaining({ title: 'Old work', dueDate: '2020-01-01', state: 'PAST_DUE' })]);
  });
});

describe('admin attendance review', () => {
  beforeEach(async () => {
    const mark = (id: string, student: string, period: number, status: string) =>
      db.insert(attendanceRecords).values({ id, institutionId: 'col', sectionId: 'a', subjectId: 'ds', date: '2026-12-01', period, studentId: student, status });
    // Student 1: 3/4 = 75%. Student 2: 1/4 = 25%.
    for (let p = 1; p <= 4; p++) {
      await mark(`a1-${p}`, 's1', p, p === 4 ? 'ABSENT' : p === 3 ? 'LATE' : 'PRESENT');
      await mark(`a2-${p}`, 's2', p, p === 1 ? 'PRESENT' : 'ABSENT');
    }
  });

  it('summarises classes and lists students below 75%', async () => {
    const res = await request(app).get('/api/admin/attendance-review').set('Authorization', admin).expect(200);
    expect(res.body.classes.find((c: { sectionId: string }) => c.sectionId === 'a')).toMatchObject({ students: 2, averagePercent: 50, belowThreshold: 1 });
    expect(res.body.belowThreshold).toEqual([expect.objectContaining({ studentNumber: 'S2', percent: 25, classLabel: 'BCA · Sem 3 · A' })]);
    const strict = await request(app).get('/api/admin/attendance-review?threshold=80').set('Authorization', admin).expect(200);
    expect(strict.body.belowThreshold).toHaveLength(2);
  });

  it('drills into a class with per-subject totals', async () => {
    const res = await request(app).get('/api/admin/attendance-review/classes/a').set('Authorization', admin).expect(200);
    expect(res.body.students.map((s: { studentNumber: string }) => s.studentNumber)).toEqual(['S2', 'S1']);
    expect(res.body.bySubject).toEqual([{ subjectName: 'Data Structures', total: 8, attended: 4, percent: 50 }]);
    await request(app).get('/api/admin/attendance-review').set('Authorization', classTeacher).expect(403);
  });
});
