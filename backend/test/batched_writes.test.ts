import { readFileSync } from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/db';
import {
  academicYears, assessments, attendanceRecords, auditLogs, departments, enrollments, importJobs, institutions, programs, sections,
  semesters, studentMarks, students, subjectOfferings, subjects, teachers, teachingAssignments,
  timetableEntries, users,
} from '../src/db/schema';
import { createApp } from '../src/index';
import { applyCollegeStructure, collegeStructureSchema, importRoster } from '../src/services/collegeSetup';
import { commitImport } from '../src/services/importCommit';
import { createAccessToken } from '../src/services/tokenService';
import { resetAllTables } from './helpers/cleanDb';
import { simulateRemoteTransactions, type RemoteTransactions } from './helpers/remoteTransactions';

const app = createApp();
const teacher = `Bearer ${createAccessToken({ sub: 'ct', role: 'TEACHER', institutionId: 'E-ct' })}`;
const admin = `Bearer ${createAccessToken({ sub: 'admin', role: 'ADMIN', institutionId: 'E-admin' })}`;
const structure = collegeStructureSchema.parse(JSON.parse(
  readFileSync(path.join(__dirname, '../data/seshadripuram-college-2026-27.json'), 'utf8'),
));
const CLASS_SIZE = 97; // the college's largest class
const classIds = Array.from({ length: CLASS_SIZE }, (_, i) => `s${i}`);

let remote: RemoteTransactions | undefined;
const overNetwork = (options?: Parameters<typeof simulateRemoteTransactions>[0]) => (remote = simulateRemoteTransactions(options));

beforeEach(resetAllTables);
afterEach(() => { remote?.restore(); remote = undefined; });

async function seedClass() {
  await db.insert(institutions).values({ id: 'col', code: 'SPC', name: 'Seshadripuram College' });
  await db.insert(departments).values({ id: 'ca', institutionId: 'col', code: 'CA', name: 'CA' });
  await db.insert(programs).values({ id: 'bca', departmentId: 'ca', code: 'BCA', name: 'BCA', level: 'UG', durationSemesters: 6 });
  await db.insert(academicYears).values({ id: 'ay', institutionId: 'col', label: '2026-27', startDate: '2026-06-01', endDate: '2027-05-31', isCurrent: true });
  await db.insert(semesters).values({ id: 'sem', academicYearId: 'ay', number: 3, label: 'Semester 3', isCurrent: true });
  await db.insert(users).values([
    { id: 'admin', role: 'ADMIN', institutionId: 'E-admin', collegeId: 'col', contactEmail: 'admin@c.test', accountStatus: 'ACTIVE' },
    { id: 'ct', role: 'TEACHER', institutionId: 'E-ct', collegeId: 'col', contactEmail: 'ct@c.test', accountStatus: 'ACTIVE' },
  ]);
  await db.insert(teachers).values({ id: 't-ct', userId: 'ct', employeeId: 'E-ct', fullName: 'Class Teacher', contactEmail: 'ct@c.test' });
  await db.insert(sections).values({ id: 'a', programId: 'bca', academicYearId: 'ay', semesterId: 'sem', name: 'A', room: 'N203', classTeacherId: 't-ct' });
  await db.insert(subjects).values({ id: 'ds', departmentId: 'ca', code: 'BCA301', name: 'Data Structures' });
  await db.insert(subjectOfferings).values({ id: 'off', subjectId: 'ds', sectionId: 'a', semesterId: 'sem' });
  await db.insert(teachingAssignments).values({ id: 'ta', teacherId: 't-ct', subjectOfferingId: 'off' });
  await db.insert(users).values(classIds.map((id) => ({ id: `u-${id}`, role: 'STUDENT', institutionId: `N-${id}`, collegeId: 'col', accountStatus: 'ACTIVE' })));
  await db.insert(students).values(classIds.map((id) => ({ id, userId: `u-${id}`, studentId: `N-${id}`, fullName: `Student ${id}`, contactEmail: '' })));
  await db.insert(enrollments).values(classIds.map((id) => ({ id: `e-${id}`, studentId: id, sectionId: 'a', academicYearId: 'ay', semesterId: 'sem' })));
}

describe('attendance for a full class', () => {
  beforeEach(seedClass);
  const save = (records: object[]) => request(app).post('/api/academic/attendance').set('Authorization', teacher)
    .send({ sectionId: 'a', date: '2026-12-01', period: 2, records });

  it('saves 97 students within the remote transaction limit', async () => {
    const { statements } = overNetwork();
    const response = await save(classIds.map((studentId) => ({ studentId, status: 'PRESENT' })));
    expect(response.status).toBe(201);
    expect(response.body).toEqual({ status: 'recorded', recordedCount: CLASS_SIZE, sectionId: 'a', date: '2026-12-01', period: 2 });
    expect(await db.select().from(attendanceRecords)).toHaveLength(CLASS_SIZE);
    expect(statements.length).toBeLessThanOrEqual(3);
  });

  it('corrects existing records in place and adds the missing ones', async () => {
    await save(classIds.slice(0, 50).map((studentId) => ({ studentId, status: 'PRESENT', remarks: 'first' }))).expect(201);
    await db.update(attendanceRecords).set({ createdAt: '2026-01-01', updatedAt: '2026-01-01' });
    const before = new Map((await db.select().from(attendanceRecords)).map((r) => [r.studentId, r]));

    overNetwork();
    await save(classIds.map((studentId) => ({ studentId, status: 'ABSENT' }))).expect(201);
    const after = await db.select().from(attendanceRecords);
    expect(after).toHaveLength(CLASS_SIZE);
    expect(after.every((r) => r.status === 'ABSENT' && r.remarks === null && r.recordedByUserId === 'ct')).toBe(true);
    for (const row of after.filter((r) => before.has(r.studentId))) {
      expect(row).toMatchObject({ id: before.get(row.studentId)!.id, createdAt: '2026-01-01' });
      expect(row.updatedAt).not.toBe('2026-01-01');
    }
  });

  it('keeps the old records when any part of the save fails', async () => {
    await save(classIds.map((studentId) => ({ studentId, status: 'PRESENT' }))).expect(201);
    overNetwork({ failOn: /insert into "audit_logs"/ });
    expect((await save(classIds.map((studentId) => ({ studentId, status: 'ABSENT' })))).status).toBe(500);
    expect((await db.select().from(attendanceRecords)).every((r) => r.status === 'PRESENT')).toBe(true);
  });
});

describe('marks for a full class', () => {
  beforeEach(async () => {
    await seedClass();
    await db.insert(assessments).values({ id: 'ia1', institutionId: 'col', sectionId: 'a', subjectId: 'ds', title: 'IA 1', assessmentType: 'IA1', maxMarks: 25, date: '2026-12-01' });
  });
  const save = (records: object[]) => request(app).post('/api/academic/assessments/ia1/marks').set('Authorization', teacher).send({ records });

  it('saves 97 students within the remote transaction limit', async () => {
    const { statements } = overNetwork();
    const response = await save(classIds.map((studentId, i) => ({ studentId, status: 'PRESENT', marksObtained: i % 26 })));
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'recorded', recordedCount: CLASS_SIZE, assessmentId: 'ia1' });
    expect(await db.select().from(studentMarks)).toHaveLength(CLASS_SIZE);
    expect(statements.length).toBeLessThanOrEqual(3);
  });

  it('corrects existing marks in place, clearing them for absent students', async () => {
    await save(classIds.map((studentId) => ({ studentId, status: 'PRESENT', marksObtained: 20, remarks: 'first' }))).expect(200);
    await db.update(studentMarks).set({ createdAt: '2026-01-01' });
    const ids = new Map((await db.select().from(studentMarks)).map((m) => [m.studentId, m.id]));

    overNetwork();
    await save(classIds.map((studentId, i) => (i === 0 ? { studentId, status: 'ABSENT', marksObtained: 5 } : { studentId, status: 'PRESENT', marksObtained: 21.5 }))).expect(200);
    const after = await db.select().from(studentMarks);
    expect(after).toHaveLength(CLASS_SIZE);
    expect(after.every((m) => m.id === ids.get(m.studentId) && m.createdAt === '2026-01-01' && m.remarks === null)).toBe(true);
    expect(after.find((m) => m.studentId === 's0')).toMatchObject({ status: 'ABSENT', marksObtained: null });
    expect(after.find((m) => m.studentId === 's1')).toMatchObject({ status: 'PRESENT', marksObtained: 21.5 });
  });

  it('keeps the old marks when any part of the save fails', async () => {
    await save(classIds.map((studentId) => ({ studentId, status: 'PRESENT', marksObtained: 20 }))).expect(200);
    overNetwork({ failOn: /insert into "audit_logs"/ });
    expect((await save(classIds.map((studentId) => ({ studentId, status: 'PRESENT', marksObtained: 1 })))).status).toBe(500);
    expect((await db.select().from(studentMarks)).every((m) => m.marksObtained === 20)).toBe(true);
  });
});

describe('timetable with the maximum number of periods', () => {
  beforeEach(seedClass);
  const week = Array.from({ length: 80 }, (_, i) => {
    const minute = (m: number) => `${String(7 + Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    const slot = Math.floor(i / 6);
    return { dayOfWeek: (i % 6) + 1, startTime: minute(slot * 40), endTime: minute(slot * 40 + 40), subject: `Period ${i}` };
  });
  const save = (entries: object[]) => request(app).put('/api/timetable/classes/a').set('Authorization', admin).send({ entries });

  it('saves 80 periods in a few statements', async () => {
    const { statements } = overNetwork();
    const response = await save(week);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ saved: 80 });
    expect(await db.select().from(timetableEntries)).toHaveLength(80);
    expect(statements.length).toBeLessThanOrEqual(4);
  });

  it('can clear the whole week', async () => {
    await save(week).expect(200);
    overNetwork();
    expect((await save([]).expect(200)).body).toEqual({ saved: 0 });
    expect(await db.select().from(timetableEntries)).toHaveLength(0);
  });

  it('keeps the old week when the new one cannot be written', async () => {
    await save(week).expect(200);
    overNetwork({ failOn: /insert into "timetable_entries"/ });
    expect((await save(week.slice(0, 5))).status).toBe(500);
    expect(await db.select().from(timetableEntries)).toHaveLength(80);
  });
});

describe('large admin imports', () => {
  beforeEach(async () => { await db.insert(institutions).values({ id: 'col', code: 'SPC', name: 'Seshadripuram College' }); });
  const studentRows = Array.from({ length: 1000 }, (_, i) => ({ studentId: `STU-${i}`, fullName: `Student ${i}`, contactEmail: `s${i}@c.test` }));
  const run = (entity: 'students' | 'teachers' | 'institutions', rows: Record<string, unknown>[]) => db.transaction((tx) => commitImport(tx, entity, rows, 'col'));

  it('imports 1,000 students, each linked to its own account', async () => {
    const { statements } = overNetwork();
    expect(await run('students', studentRows)).toBe(1000);
    const linked = await db.select({ number: students.studentId, login: users.institutionId, role: users.role, college: users.collegeId, email: users.contactEmail })
      .from(students).innerJoin(users, eq(students.userId, users.id));
    expect(linked).toHaveLength(1000);
    expect(linked.every((r) => r.number === r.login && r.role === 'STUDENT' && r.college === 'col' && r.email === `s${r.number.slice(4)}@c.test`)).toBe(true);
    expect(statements.length).toBeLessThanOrEqual(12);
  });

  it('imports 1,000 teachers', async () => {
    const { statements } = overNetwork();
    expect(await run('teachers', Array.from({ length: 1000 }, (_, i) => ({ employeeId: `EMP-${i}`, fullName: `Teacher ${i}`, contactEmail: `t${i}@c.test` })))).toBe(1000);
    expect(await db.select().from(teachers)).toHaveLength(1000);
    expect((await db.select().from(users)).every((u) => u.role === 'TEACHER')).toBe(true);
    expect(statements.length).toBeLessThanOrEqual(12);
  });

  it('imports 200 institutions', async () => {
    const { statements } = overNetwork();
    expect(await run('institutions', Array.from({ length: 200 }, (_, i) => ({ code: `C-${i}`, name: `College ${i}`, city: '' })))).toBe(200);
    expect((await db.select().from(institutions).where(eq(institutions.code, 'C-7')).get())).toMatchObject({ name: 'College 7', city: null });
    expect(statements.length).toBeLessThanOrEqual(3);
  });

  it('names the exact conflicting row and saves nothing', async () => {
    await db.insert(users).values({ id: 'taken', role: 'TEACHER', institutionId: 'STU-900', collegeId: 'col' });
    overNetwork();
    await expect(run('students', studentRows)).rejects.toMatchObject({ code: 'CONFLICT', rowNumber: 901, message: 'User with ID STU-900 already exists' });
    expect(await db.select().from(students)).toHaveLength(0);
    expect(await db.select().from(users)).toHaveLength(1);
  });

  it('rejects a number repeated inside the file', async () => {
    await expect(run('students', [studentRows[0]!, studentRows[1]!, { ...studentRows[0]!, contactEmail: 'other@c.test' }]))
      .rejects.toMatchObject({ code: 'CONFLICT', rowNumber: 3, message: 'Student ID STU-0 already exists' });
    await expect(run('institutions', [{ code: 'X', name: 'X' }, { code: 'X', name: 'Y' }]))
      .rejects.toMatchObject({ code: 'CONFLICT', rowNumber: 2, message: 'Institution code X already exists' });
  });

  it('saves nothing when an email is already used', async () => {
    await db.insert(users).values({ id: 'taken', role: 'TEACHER', institutionId: 'E-1', collegeId: 'col', contactEmail: 'S500@c.test' });
    await expect(run('students', studentRows)).rejects.toThrow();
    expect(await db.select().from(students)).toHaveLength(0);
  });

  it('commits a 1,000-row import through the admin API', async () => {
    await db.insert(users).values({ id: 'admin', role: 'ADMIN', institutionId: 'E-admin', collegeId: 'col', contactEmail: 'admin@c.test', accountStatus: 'ACTIVE' });
    await db.insert(importJobs).values({
      id: 'job', actorUserId: 'admin', collegeId: 'col', entity: 'students', totalRows: 1000, validRows: 1000, invalidRows: 0, errorsJson: '[]', payloadJson: JSON.stringify(studentRows),
    });
    overNetwork();
    const response = await request(app).post('/api/admin/imports/job/commit').set('Authorization', admin);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'COMMITTED', insertedRows: 1000, transactionMode: 'ALL_OR_NOTHING' });
  });
});

describe('college setup and roster', () => {
  // Synthetic students only, spread over the real class list.
  const roster = Array.from({ length: 1008 }, (_, i) => {
    const section = structure.sections[i % structure.sections.length]!;
    return { year: section.year, program: section.program, section: section.name, id: `test${String(i).padStart(4, '0')}`, name: `Test ${i}`, sectionSource: i % 4 ? 'sheet' : 'inferred' };
  });
  const setUp = (rows: unknown[] = roster) => db.transaction(async (tx) => {
    const setup = await applyCollegeStructure(tx, structure);
    return { setup, report: await importRoster(tx, structure, setup, rows) };
  });

  it('creates the college with 1,008 students within the remote transaction limit', async () => {
    const calls = overNetwork();
    const { report } = await setUp();
    expect(report).toMatchObject({ total: 1008, createdStudents: 1008, alreadyPresent: 0, enrolled: 1008, needsReview: 252, errors: [] });
    expect(calls.statements.length).toBeLessThanOrEqual(30);
    expect(calls.maxParameters).toBeLessThanOrEqual(8000);

    const placed = await db.select({ number: students.studentId, login: users.institutionId, section: sections.name, year: enrollments.semesterId, review: enrollments.needsReview })
      .from(enrollments).innerJoin(students, eq(enrollments.studentId, students.id)).innerJoin(users, eq(students.userId, users.id)).innerJoin(sections, eq(enrollments.sectionId, sections.id));
    expect(placed).toHaveLength(1008);
    expect(placed.every((p) => p.number === p.login)).toBe(true);
    const tenth = roster[10]!;
    expect(placed.find((p) => p.number === 'TEST0010')).toMatchObject({ section: tenth.section, review: false });
  });

  it('changes nothing on a second run and keeps students an admin has moved', async () => {
    const { setup } = await setUp();
    const moved = (await db.select().from(students).where(eq(students.studentId, 'TEST0001')).get())!;
    const target = setup.sectionIdByKey.get('BBA|1|A')!;
    await db.update(enrollments).set({ sectionId: target, needsReview: false }).where(eq(enrollments.studentId, moved.id));

    overNetwork();
    const second = await setUp();
    expect(second.setup.report).toEqual({ created: {}, updated: {} });
    expect(second.report).toMatchObject({ createdStudents: 0, alreadyPresent: 1008, enrolled: 0, needsReview: 252, errors: [] });
    expect(await db.select().from(enrollments)).toHaveLength(1008);
    expect((await db.select().from(enrollments).where(eq(enrollments.studentId, moved.id)).get())!.sectionId).toBe(target);
    expect(await db.select().from(auditLogs)).toHaveLength(1);
  });

  it('updates every changed room together without replacing the classes', async () => {
    const { setup } = await setUp([]);
    const { statements } = overNetwork();
    const moved = { ...structure, sections: structure.sections.map((s) => ({ ...s, room: `X${s.room}` })) };
    const second = await db.transaction((tx) => applyCollegeStructure(tx, moved));
    expect(second.report).toEqual({ created: {}, updated: { sectionRooms: 42 } });
    expect([...second.sectionIdByKey]).toEqual([...setup.sectionIdByKey]);
    expect((await db.select().from(sections)).every((s) => s.room!.startsWith('X'))).toBe(true);
    expect(statements.length).toBeLessThanOrEqual(7);
  });

  it('reports numbers owned by another college or a staff account', async () => {
    await db.insert(institutions).values({ id: 'other', code: 'OTHER', name: 'Other College' });
    await db.insert(users).values([
      { id: 'u-far', role: 'STUDENT', institutionId: 'TEST0000', collegeId: 'other' },
      { id: 'u-staff', role: 'TEACHER', institutionId: 'TEST0001', collegeId: 'other' },
    ]);
    await db.insert(students).values({ id: 'far', userId: 'u-far', studentId: 'TEST0000', fullName: 'Far', contactEmail: '' });
    const { report } = await setUp(roster.slice(0, 3));
    expect(report.errors).toEqual([
      { row: 1, id: 'TEST0000', message: 'Number belongs to another college' },
      { row: 2, id: 'TEST0001', message: 'Number is already used by a non-student account' },
    ]);
    expect(report.createdStudents).toBe(1);
  });
});
