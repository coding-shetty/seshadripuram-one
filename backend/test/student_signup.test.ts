import { eq } from 'drizzle-orm';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../src/db';
import {
  academicYears, departments, enrollments, institutions, programs, sections, semesters, students, teachers, users,
} from '../src/db/schema';
import { createApp } from '../src/index';
import { createAccessToken } from '../src/services/tokenService';
import { resetAllTables } from './helpers/cleanDb';

const app = createApp();
const PASSWORD = 'my-new-password-123';

function captureOtp() {
  const spy = vi.spyOn(console, 'info').mockImplementation(() => undefined);
  return () => {
    const output = spy.mock.calls.map((call) => call.join(' ')).join(' ');
    spy.mockRestore();
    return /otp=(\d{6})/.exec(output)?.[1];
  };
}

async function requestCode(number: string, email: string) {
  const read = captureOtp();
  const response = await request(app).post('/api/auth/signup/request').send({ institutionId: number, email });
  return { response, otp: read() };
}

async function signUp(number: string, email: string) {
  const { response, otp } = await requestCode(number, email);
  expect(response.status).toBe(202);
  return request(app).post('/api/auth/signup/complete').send({ institutionId: number, otp, password: PASSWORD });
}

const token = (sub: string, role: 'ADMIN' | 'TEACHER' | 'STUDENT') => `Bearer ${createAccessToken({ sub, role, institutionId: sub })}`;

beforeEach(async () => {
  await resetAllTables();
  await db.insert(institutions).values({ id: 'col', code: 'SPC', name: 'Seshadripuram College' });
  await db.insert(institutions).values({ id: 'other-col', code: 'OTH', name: 'Other College' });
  await db.insert(departments).values({ id: 'dept', institutionId: 'col', code: 'CA', name: 'Computer Applications' });
  await db.insert(programs).values({ id: 'bca', departmentId: 'dept', code: 'BCA', name: 'BCA', level: 'UG', durationSemesters: 6 });
  await db.insert(academicYears).values({ id: 'ay', institutionId: 'col', label: '2026-27', startDate: '2026-06-01', endDate: '2027-05-31', isCurrent: true });
  await db.insert(semesters).values({ id: 'sem3', academicYearId: 'ay', number: 3, label: 'Semester 3', isCurrent: true });

  const staff = [
    ['admin', 'ADMIN'], ['ct', 'TEACHER'], ['hod', 'TEACHER'], ['other-t', 'TEACHER'], ['foreign-admin', 'ADMIN'],
  ] as const;
  for (const [id, role] of staff) {
    await db.insert(users).values({
      id, role, institutionId: `EMP-${id}`, collegeId: id === 'foreign-admin' ? 'other-col' : 'col',
      contactEmail: `${id}@college.test`, accountStatus: 'ACTIVE', passwordHash: 'x',
    });
    if (role === 'TEACHER') {
      await db.insert(teachers).values({ id: `t-${id}`, userId: id, employeeId: `EMP-${id}`, fullName: id, contactEmail: `${id}@college.test` });
    }
  }
  await db.update(departments).set({ hodTeacherId: 't-hod' }).where(eq(departments.id, 'dept'));
  await db.insert(sections).values([
    { id: 'sec-a', programId: 'bca', academicYearId: 'ay', semesterId: 'sem3', name: 'A', room: 'N203', classTeacherId: 't-ct' },
    { id: 'sec-b', programId: 'bca', academicYearId: 'ay', semesterId: 'sem3', name: 'B', room: '407' },
  ]);

  for (const [n, section] of [['1', 'sec-a'], ['2', 'sec-b']] as const) {
    await db.insert(users).values({ id: `su${n}`, role: 'STUDENT', institutionId: `U18GH25S000${n}`, collegeId: 'col', contactEmail: null });
    await db.insert(students).values({ id: `s${n}`, userId: `su${n}`, studentId: `U18GH25S000${n}`, fullName: `Student ${n}`, contactEmail: '' });
    await db.insert(enrollments).values({ id: `e${n}`, studentId: `s${n}`, sectionId: section, academicYearId: 'ay', semesterId: 'sem3' });
  }
});

describe('student sign-up', () => {
  it('binds a personal email and waits for approval before sign-in', async () => {
    const done = await signUp('u18gh25s0001', 'Priya.Personal@Gmail.com');
    expect(done.status).toBe(201);
    expect(done.body.status).toBe('PENDING_APPROVAL');

    const user = await db.select().from(users).where(eq(users.id, 'su1')).get();
    expect(user).toMatchObject({ accountStatus: 'PENDING_APPROVAL', contactEmail: 'priya.personal@gmail.com' });

    const login = await request(app).post('/api/auth/login').send({ institutionId: 'U18GH25S0001', password: PASSWORD });
    expect(login.status).toBe(403);
    expect(login.body.code).toBe('PENDING_APPROVAL');

    const wrong = await request(app).post('/api/auth/login').send({ institutionId: 'U18GH25S0001', password: 'wrong-password-000' });
    expect(wrong.status).toBe(401);
  });

  it('masks the email in the response', async () => {
    const { response } = await requestCode('U18GH25S0001', 'priya@gmail.com');
    expect(response.body.message).toContain('pr***@gmail.com');
  });

  it('rejects a number that is not in the college list', async () => {
    const { response, otp } = await requestCode('U18GH99S9999', 'x@gmail.com');
    expect(response.status).toBe(404);
    expect(otp).toBeUndefined();
  });

  it('allows one email for one number only', async () => {
    expect((await signUp('U18GH25S0001', 'shared@gmail.com')).status).toBe(201);
    const { response, otp } = await requestCode('U18GH25S0002', 'SHARED@gmail.com');
    expect(response.status).toBe(409);
    expect(otp).toBeUndefined();
    // Staff emails are taken too.
    expect((await requestCode('U18GH25S0002', 'ct@college.test')).response.status).toBe(409);
  });

  it('re-checks the email when completing, in case another student took it meanwhile', async () => {
    const first = await requestCode('U18GH25S0001', 'race@gmail.com');
    expect((await signUp('U18GH25S0002', 'race@gmail.com')).status).toBe(201);
    const late = await request(app).post('/api/auth/signup/complete').send({ institutionId: 'U18GH25S0001', otp: first.otp, password: PASSWORD });
    expect(late.status).toBe(409);
  });

  it('refuses a second sign-up for a number that is waiting for approval', async () => {
    await signUp('U18GH25S0001', 'a@gmail.com');
    const { response } = await requestCode('U18GH25S0001', 'b@gmail.com');
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('PENDING_APPROVAL');
  });

  it('locks the code after five wrong attempts', async () => {
    const { otp } = await requestCode('U18GH25S0001', 'a@gmail.com');
    const wrong = otp === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) {
      expect((await request(app).post('/api/auth/signup/complete').send({ institutionId: 'U18GH25S0001', otp: wrong, password: PASSWORD })).status).toBe(400);
    }
    const locked = await request(app).post('/api/auth/signup/complete').send({ institutionId: 'U18GH25S0001', otp, password: PASSWORD });
    expect(locked.status).toBe(429);
  });

  it('does not let the activation flow bypass approval', async () => {
    await signUp('U18GH25S0001', 'a@gmail.com');
    const read = captureOtp();
    await request(app).post('/api/auth/request-activation').send({ institutionId: 'U18GH25S0001' }).expect(202);
    expect(read()).toBeUndefined();
  });
});

describe('sign-up approvals', () => {
  beforeEach(async () => {
    await signUp('U18GH25S0001', 'one@gmail.com');
    await signUp('U18GH25S0002', 'two@gmail.com');
  });

  const list = async (sub: string, role: 'ADMIN' | 'TEACHER') =>
    (await request(app).get('/api/approvals/students').set('Authorization', token(sub, role)).expect(200)).body.students as { userId: string; className: string; room: string }[];

  it('shows each approver only the students they look after', async () => {
    expect((await list('ct', 'TEACHER')).map((s) => s.userId)).toEqual(['su1']);
    expect((await list('hod', 'TEACHER')).map((s) => s.userId)).toEqual(['su1', 'su2']);
    expect(await list('other-t', 'TEACHER')).toEqual([]);
    expect((await list('admin', 'ADMIN')).length).toBe(2);
    expect(await list('foreign-admin', 'ADMIN')).toEqual([]);
    expect((await list('ct', 'TEACHER'))[0]).toMatchObject({ className: 'BCA · Sem 3 · A', room: 'N203' });
  });

  it('lets the class teacher approve, after which the student can sign in', async () => {
    await request(app).post('/api/approvals/students/su1/approve').set('Authorization', token('ct', 'TEACHER')).expect(200);
    const login = await request(app).post('/api/auth/login').send({ institutionId: 'U18GH25S0001', password: PASSWORD });
    expect(login.status).toBe(200);
    expect(login.body.user.name).toBe('Student 1');
  });

  it('blocks teachers from approving students outside their classes', async () => {
    await request(app).post('/api/approvals/students/su2/approve').set('Authorization', token('ct', 'TEACHER')).expect(404);
    await request(app).post('/api/approvals/students/su1/approve').set('Authorization', token('other-t', 'TEACHER')).expect(404);
    await request(app).post('/api/approvals/students/su1/approve').set('Authorization', token('su1', 'STUDENT')).expect(401);
  });

  it('approves everyone in scope with Approve all', async () => {
    const res = await request(app).post('/api/approvals/students/approve-all').set('Authorization', token('hod', 'TEACHER')).send({}).expect(200);
    expect(res.body.approved).toBe(2);
    expect(await list('admin', 'ADMIN')).toEqual([]);
  });

  it('Approve all ignores IDs outside the caller\'s scope', async () => {
    const res = await request(app).post('/api/approvals/students/approve-all').set('Authorization', token('ct', 'TEACHER')).send({ userIds: ['su1', 'su2'] }).expect(200);
    expect(res.body.approved).toBe(1);
  });

  it('rejecting frees the number and the email for a fresh sign-up', async () => {
    await request(app).post('/api/approvals/students/su1/reject').set('Authorization', token('ct', 'TEACHER')).expect(200);
    const user = await db.select().from(users).where(eq(users.id, 'su1')).get();
    expect(user).toMatchObject({ accountStatus: 'PRE_PROVISIONED', contactEmail: null, passwordHash: null });
    expect((await signUp('U18GH25S0001', 'one@gmail.com')).status).toBe(201);
  });
});
