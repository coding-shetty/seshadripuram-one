/**
 * Demo data for trying every role: npm run demo:seed
 *
 * Uses the real class/room list but only made-up people, all with IDs starting
 * DEMO-. Every demo account shares the password in docs/demo-accounts.md.
 *
 * Safety: refuses in production, refuses a remote database unless
 * --allow-remote-demo is passed (a separate showcase database only), and
 * refuses any database that already holds non-demo users.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import bcrypt from 'bcrypt';
import { sql } from 'drizzle-orm';
import { db } from '../db';
import {
  announcements, assessments, attendanceRecords, classGroupMembers, departments, enrollments, leaveRequests, sections,
  studentMarks, students, subjectOfferings, subjects, teachers, teachingAssignments, timetableEntries, users,
} from '../db/schema';
import { applyCollegeStructure, collegeStructureSchema, sectionKey } from '../services/collegeSetup';

export const DEMO_PASSWORD = 'Demo@Seshadripuram1';
const STRUCTURE = path.resolve(__dirname, '../../data/seshadripuram-college-2026-27.json');

// Deterministic pseudo-random numbers so every run builds the same data.
let seed = 20261210;
const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

const iso = (d: Date) => d.toISOString().slice(0, 10);
const daysFromToday = (n: number) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + n); return iso(d); };

interface Person { id: string; userId: string; loginId: string; name: string; email: string }

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('Demo data never runs with NODE_ENV=production.');
  const url = process.env.TURSO_DATABASE_URL ?? '';
  if (url && !url.startsWith('file:') && !process.argv.includes('--allow-remote-demo')) {
    throw new Error('This database is not a local file. Use --allow-remote-demo only for a separate showcase database, never the college\'s real one.');
  }
  const existing = await db.select({ loginId: users.institutionId }).from(users);
  if (existing.some((u) => !(u.loginId ?? '').toUpperCase().startsWith('DEMO-'))) {
    throw new Error('This database already has real (non-demo) accounts. Demo data is only for an empty or demo database.');
  }
  if (existing.length > 0) {
    console.info('Demo data is already loaded. To start fresh, delete the local database file and run migrations again.');
    return;
  }

  const structure = collegeStructureSchema.parse(JSON.parse(await readFile(STRUCTURE, 'utf8')));
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);
  const now = new Date().toISOString();

  await db.transaction(async (tx) => {
    const setup = await applyCollegeStructure(tx, structure);
    const collegeId = setup.collegeId;
    const sem = (n: number) => setup.semesterIdByNumber.get(n)!;
    const bca = setup.sectionIdByKey.get(sectionKey('BCA', 2, 'A'))!; // BCA · Sem 3 · A, room N203
    const bba = setup.sectionIdByKey.get(sectionKey('BBA', 1, 'A'))!; // BBA · Sem 1 · A, room 223
    const dept = async (code: string) => (await tx.select().from(departments).where(sql`${departments.code} = ${code} and ${departments.institutionId} = ${collegeId}`).get())!.id;
    const caDept = await dept('CA');
    const mgtDept = await dept('MGT');

    // --- Admin -----------------------------------------------------------
    await tx.insert(users).values({
      id: 'demo-admin', role: 'ADMIN', institutionId: 'DEMO-ADMIN', collegeId, contactEmail: 'demo.admin@example.test',
      passwordHash, accountStatus: 'ACTIVE',
    });

    // --- Teachers --------------------------------------------------------
    const teacher = async (loginId: string, name: string, department: string, designation: string): Promise<Person> => {
      const key = loginId.toLowerCase();
      const email = `${key}@example.test`;
      await tx.insert(users).values({ id: `u-${key}`, role: 'TEACHER', institutionId: loginId, collegeId, contactEmail: email, passwordHash, accountStatus: 'ACTIVE' });
      await tx.insert(teachers).values({ id: `t-${key}`, userId: `u-${key}`, employeeId: loginId, fullName: name, contactEmail: email, department, designation });
      return { id: `t-${key}`, userId: `u-${key}`, loginId, name, email };
    };
    const hodCa = await teacher('DEMO-HOD-CA', 'Dr. Asha Rao', 'Computer Applications', 'Head of Department');
    const ctBca = await teacher('DEMO-CT-BCA', 'Prof. Kiran Kumar', 'Computer Applications', 'Assistant Professor');
    const stBca = await teacher('DEMO-ST-BCA', 'Ms. Meera Nair', 'Computer Applications', 'Assistant Professor');
    const hodMgt = await teacher('DEMO-HOD-MGT', 'Dr. Ravi Shankar', 'Management', 'Head of Department');
    const ctBba = await teacher('DEMO-CT-BBA', 'Ms. Lakshmi Iyer', 'Management', 'Assistant Professor');

    await tx.update(departments).set({ hodTeacherId: hodCa.id }).where(sql`${departments.id} = ${caDept}`);
    await tx.update(departments).set({ hodTeacherId: hodMgt.id }).where(sql`${departments.id} = ${mgtDept}`);
    await tx.update(sections).set({ classTeacherId: ctBca.id }).where(sql`${sections.id} = ${bca}`);
    await tx.update(sections).set({ classTeacherId: ctBba.id }).where(sql`${sections.id} = ${bba}`);

    // --- Subjects, offerings and teachers ----------------------------------
    const offerings: { sectionId: string; subjectId: string; name: string; teacher: Person }[] = [];
    const offer = async (sectionId: string, semesterId: string, departmentId: string, code: string, name: string, by: Person) => {
      const subjectId = `subj-${code.toLowerCase()}`;
      await tx.insert(subjects).values({ id: subjectId, departmentId, code, name, credits: 4 });
      const offeringId = `off-${code.toLowerCase()}`;
      await tx.insert(subjectOfferings).values({ id: offeringId, subjectId, sectionId, semesterId });
      await tx.insert(teachingAssignments).values({ id: `ta-${code.toLowerCase()}`, teacherId: by.id, subjectOfferingId: offeringId });
      offerings.push({ sectionId, subjectId, name, teacher: by });
    };
    await offer(bca, sem(3), caDept, 'BCA301', 'Data Structures', ctBca);
    await offer(bca, sem(3), caDept, 'BCA302', 'Operating Systems', stBca);
    await offer(bca, sem(3), caDept, 'BCA303', 'Database Management Systems', stBca);
    await offer(bca, sem(3), caDept, 'BCA304', 'Statistics', hodCa);
    await offer(bba, sem(1), mgtDept, 'BBA101', 'Principles of Management', ctBba);
    await offer(bba, sem(1), mgtDept, 'BBA102', 'Financial Accounting', hodMgt);

    const members = new Map<string, 'CLASS_TEACHER' | 'SUBJECT_TEACHER'>();
    for (const o of offerings) members.set(`${o.sectionId}|${o.teacher.id}`, 'SUBJECT_TEACHER');
    members.set(`${bca}|${ctBca.id}`, 'CLASS_TEACHER');
    members.set(`${bba}|${ctBba.id}`, 'CLASS_TEACHER');
    for (const [key, role] of members) {
      const [sectionId, teacherId] = key.split('|') as [string, string];
      await tx.insert(classGroupMembers).values({ id: `cgm-${sectionId}-${teacherId}`, sectionId, teacherId, role });
    }

    // --- Students ------------------------------------------------------------
    // Status per student: ACTIVE can log in; PENDING waits in the class teacher's
    // approval queue; NEW has not signed up yet (try "New student? Create your account").
    const bcaNames = ['Aarav Shetty', 'Diya Reddy', 'Rohan Gowda', 'Sneha Patil', 'Karthik Naik', 'Ananya Hegde', 'Vikram Joshi',
      'Pooja Kulkarni', 'Nikhil Rao', 'Kavya Murthy', 'Arjun Bhat', 'Ishita Menon', 'Siddharth Pai', 'Meghana Desai'];
    const bbaNames = ['Rahul Verma', 'Priya Nair', 'Aditya Kamath', 'Shreya Acharya', 'Manoj Prabhu', 'Divya Shenoy'];
    const studentRows: (Person & { sectionId: string })[] = [];
    const addStudent = async (sectionId: string, semesterId: string, loginId: string, name: string, status: 'ACTIVE' | 'PENDING' | 'NEW') => {
      const key = loginId.toLowerCase();
      const email = status === 'NEW' ? null : `${key}@example.test`;
      await tx.insert(users).values({
        id: `u-${key}`, role: 'STUDENT', institutionId: loginId, collegeId, contactEmail: email,
        passwordHash: status === 'NEW' ? null : passwordHash,
        accountStatus: status === 'ACTIVE' ? 'ACTIVE' : status === 'PENDING' ? 'PENDING_APPROVAL' : 'PRE_PROVISIONED',
      });
      await tx.insert(students).values({ id: `s-${key}`, userId: `u-${key}`, studentId: loginId, fullName: name, contactEmail: email ?? '' });
      await tx.insert(enrollments).values({
        id: `e-${key}`, studentId: `s-${key}`, sectionId, academicYearId: setup.academicYearId, semesterId,
        needsReview: loginId.endsWith('14'),
      });
      if (status === 'ACTIVE') studentRows.push({ id: `s-${key}`, userId: `u-${key}`, loginId, name, email: email!, sectionId });
    };
    for (const [i, name] of bcaNames.entries()) {
      const n = String(i + 1).padStart(2, '0');
      await addStudent(bca, sem(3), `DEMO-BCA-${n}`, name, i < 10 ? 'ACTIVE' : i < 12 ? 'PENDING' : 'NEW');
    }
    for (const [i, name] of bbaNames.entries()) {
      const n = String(i + 1).padStart(2, '0');
      await addStudent(bba, sem(1), `DEMO-BBA-${n}`, name, i < 5 ? 'ACTIVE' : 'NEW');
    }

    // --- Timetable (Mon-Sat) ---------------------------------------------------
    const slots = [['09:00', '10:00'], ['10:00', '11:00'], ['11:15', '12:15'], ['12:15', '13:15']] as const;
    const week: { sectionId: string; day: number; slot: number; subjectId: string | null; label: string; teacher: Person | null }[] = [];
    for (const sectionId of [bca, bba]) {
      const classOfferings = offerings.filter((o) => o.sectionId === sectionId);
      for (let day = 1; day <= 6; day++) {
        const periods = day === 6 ? 2 : 4;
        for (let slot = 0; slot < periods; slot++) {
          const isLibrary = day === 3 && slot === 3;
          const o = classOfferings[(day + slot) % classOfferings.length]!;
          week.push({ sectionId, day, slot, subjectId: isLibrary ? null : o.subjectId, label: isLibrary ? 'Library' : o.name, teacher: isLibrary ? null : o.teacher });
        }
      }
    }
    const roomOf = { [bca]: 'N203', [bba]: '223' } as Record<string, string>;
    const labelOf = { [bca]: 'BCA · Sem 3 · A', [bba]: 'BBA · Sem 1 · A' } as Record<string, string>;
    for (const p of week) {
      await tx.insert(timetableEntries).values({
        id: `tt-${p.sectionId}-${p.day}-${p.slot}`, institutionId: collegeId, sectionId: p.sectionId, teacherId: p.teacher?.id ?? null,
        dayOfWeek: p.day, startTime: slots[p.slot]![0], endTime: slots[p.slot]![1], subject: p.label, teacherName: p.teacher?.name ?? '',
        room: roomOf[p.sectionId]!, sectionName: labelOf[p.sectionId]!,
      });
    }

    // --- Attendance for the last 4 weeks ----------------------------------------
    // Most students attend ~90%; DEMO-BCA-03 (~60%) and DEMO-BCA-07 (~70%) fall below 75%.
    const rate = (loginId: string) => (loginId === 'DEMO-BCA-03' ? 0.6 : loginId === 'DEMO-BCA-07' ? 0.7 : loginId === 'DEMO-BBA-02' ? 0.68 : 0.92);
    const rows: (typeof attendanceRecords.$inferInsert)[] = [];
    for (let back = 28; back >= 1; back--) {
      const date = new Date(); date.setUTCDate(date.getUTCDate() - back);
      const dow = date.getUTCDay(); // 0 = Sunday
      if (dow === 0) continue;
      for (const p of week.filter((w) => w.day === dow && w.subjectId)) {
        for (const s of studentRows.filter((st) => st.sectionId === p.sectionId)) {
          const roll = random();
          const status = roll < rate(s.loginId) ? (roll > rate(s.loginId) - 0.04 ? 'LATE' : 'PRESENT') : 'ABSENT';
          rows.push({
            id: `att-${p.sectionId}-${iso(date)}-${p.slot}-${s.id}`, institutionId: collegeId, sectionId: p.sectionId, subjectId: p.subjectId,
            teacherId: p.teacher!.id, date: iso(date), period: p.slot + 1, studentId: s.id, status, recordedByUserId: p.teacher!.userId,
          });
        }
      }
    }
    for (let i = 0; i < rows.length; i += 200) await tx.insert(attendanceRecords).values(rows.slice(i, i + 200));

    // --- Assessments, assignments and marks --------------------------------------
    const assess = async (id: string, o: (typeof offerings)[number], title: string, type: string, maxMarks: number, date: string, extra: { dueDate?: string; description?: string } = {}, graded = true) => {
      await tx.insert(assessments).values({
        id, institutionId: collegeId, sectionId: o.sectionId, subjectId: o.subjectId, title, assessmentType: type, maxMarks, weightage: 100,
        date, dueDate: extra.dueDate ?? null, description: extra.description ?? null, createdById: o.teacher.userId, createdAt: now, updatedAt: now,
      });
      if (!graded) return;
      for (const s of studentRows.filter((st) => st.sectionId === o.sectionId)) {
        const marks = Math.round(maxMarks * (0.45 + random() * 0.5));
        await tx.insert(studentMarks).values({ id: `mk-${id}-${s.id}`, assessmentId: id, studentId: s.id, marksObtained: marks, gradedByUserId: o.teacher.userId });
      }
    };
    const [ds, os, dbms, , pom, fa] = offerings as [typeof offerings[number], typeof offerings[number], typeof offerings[number], typeof offerings[number], typeof offerings[number], typeof offerings[number]];
    await assess('as-ds-ia1', ds, 'Internal Assessment 1', 'IA1', 25, daysFromToday(-20));
    await assess('as-os-ia1', os, 'Internal Assessment 1', 'IA1', 25, daysFromToday(-18));
    await assess('as-pom-ia1', pom, 'Internal Assessment 1', 'IA1', 25, daysFromToday(-19));
    await assess('as-ds-asg1', ds, 'Assignment 1: Arrays and linked lists', 'ASSIGNMENT', 10, daysFromToday(-14),
      { dueDate: daysFromToday(-7), description: 'Write programs for insertion and deletion in arrays and singly linked lists.' });
    await assess('as-dbms-asg1', dbms, 'Assignment 1: ER diagrams', 'ASSIGNMENT', 10, daysFromToday(-10),
      { dueDate: daysFromToday(-2), description: 'Draw the ER diagram for a college library system.' }, false);
    await assess('as-os-asg2', os, 'Assignment 2: CPU scheduling', 'ASSIGNMENT', 10, daysFromToday(-1),
      { dueDate: daysFromToday(6), description: 'Solve the 5 scheduling problems shared in class (FCFS, SJF, Round Robin).' }, false);
    await assess('as-fa-asg1', fa, 'Assignment 1: Journal entries', 'ASSIGNMENT', 10, daysFromToday(-3),
      { dueDate: daysFromToday(4), description: 'Pass journal entries for the 15 transactions in the handout.' }, false);

    // --- Leave requests ----------------------------------------------------------
    await tx.insert(leaveRequests).values([
      { id: 'lv-1', institutionId: collegeId, studentId: 's-demo-bca-02', leaveType: 'MEDICAL', startDate: daysFromToday(1), endDate: daysFromToday(2), reason: 'Fever; doctor advised two days of rest.' },
      { id: 'lv-2', institutionId: collegeId, studentId: 's-demo-bca-05', leaveType: 'ON_DUTY_SPORTS', startDate: daysFromToday(5), endDate: daysFromToday(5), reason: 'Inter-college cricket match.' },
      { id: 'lv-3', institutionId: collegeId, studentId: 's-demo-bca-01', leaveType: 'PERSONAL', startDate: daysFromToday(-9), endDate: daysFromToday(-9), reason: 'Family function.', status: 'APPROVED', reviewedByTeacherId: ctBca.id, reviewRemarks: 'Approved', reviewedAt: now },
      { id: 'lv-4', institutionId: collegeId, studentId: 's-demo-bba-01', leaveType: 'ON_DUTY_CULTURAL', startDate: daysFromToday(3), endDate: daysFromToday(4), reason: 'Representing the college at a cultural fest.' },
    ]);

    // --- Announcements -----------------------------------------------------------
    await tx.insert(announcements).values([
      { id: 'an-1', institutionId: collegeId, title: 'Welcome to Seshadripuram One', body: 'Attendance, marks, timetable, assignments and leave are now in one app. This is demo data.', category: 'GENERAL', isPublished: true, publishedAt: now, createdByUserId: 'demo-admin' },
      { id: 'an-2', institutionId: collegeId, sectionId: bca, title: 'IA 2 timetable', body: 'Internal Assessment 2 starts next Monday. Syllabus: units 3 and 4.', category: 'ACADEMIC', isPublished: true, publishedAt: now, createdByUserId: ctBca.userId },
    ]);
  });

  console.info('Demo data loaded. Accounts and the shared password are listed in docs/demo-accounts.md.');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Demo seed failed');
  process.exitCode = 1;
});
