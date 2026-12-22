import { randomUUID } from 'node:crypto';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { insertInBatches, selectInBatches } from '../db/batch';
import {
  academicYears, auditLogs, departments, enrollments, institutions, programs, sections, semesters, students, users,
} from '../db/schema';

/**
 * Operator-only setup of a college's academic structure and its student roster.
 * Every step is idempotent: running it twice changes nothing the second time.
 * Existing rows are read up front and new ones written together, because Turso
 * ends a transaction after 5 seconds.
 */

const sectionSchema = z.object({
  program: z.string().trim().min(1),
  year: z.number().int().min(1).max(6),
  name: z.string().trim().min(1).max(10),
  room: z.string().trim().min(1).max(40),
  floor: z.string().trim().min(1).max(120),
});

export const collegeStructureSchema = z.object({
  college: z.object({ code: z.string().trim().min(1), name: z.string().trim().min(1), city: z.string().trim().optional() }),
  academicYear: z.object({ label: z.string().trim().min(1), startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
  semesters: z.array(z.object({ number: z.number().int().min(1).max(12), label: z.string().trim().min(1), isCurrent: z.boolean().default(false) })).min(1),
  departments: z.array(z.object({ code: z.string().trim().min(1), name: z.string().trim().min(1) })).min(1),
  programs: z.array(z.object({
    code: z.string().trim().min(1), departmentCode: z.string().trim().min(1), name: z.string().trim().min(1),
    level: z.enum(['UG', 'PG']), durationSemesters: z.number().int().min(1).max(12),
  })).min(1),
  yearToSemester: z.record(z.string(), z.number().int()),
  sections: z.array(sectionSchema).min(1),
}).superRefine((value, ctx) => {
  const deptCodes = new Set(value.departments.map((d) => d.code));
  const programCodes = new Set(value.programs.map((p) => p.code));
  const semesterNumbers = new Set(value.semesters.map((s) => s.number));
  value.programs.forEach((p, i) => {
    if (!deptCodes.has(p.departmentCode)) ctx.addIssue({ code: 'custom', path: ['programs', i], message: `Unknown department ${p.departmentCode}` });
  });
  const seen = new Set<string>();
  value.sections.forEach((s, i) => {
    if (!programCodes.has(s.program)) ctx.addIssue({ code: 'custom', path: ['sections', i], message: `Unknown program ${s.program}` });
    const semester = value.yearToSemester[String(s.year)];
    if (semester === undefined || !semesterNumbers.has(semester)) ctx.addIssue({ code: 'custom', path: ['sections', i], message: `No semester for year ${s.year}` });
    const key = sectionKey(s.program, s.year, s.name);
    if (seen.has(key)) ctx.addIssue({ code: 'custom', path: ['sections', i], message: `Duplicate section ${key}` });
    seen.add(key);
  });
});

export type CollegeStructure = z.infer<typeof collegeStructureSchema>;

export const rosterRowSchema = z.object({
  year: z.number().int().min(1).max(6),
  program: z.string().trim().min(1),
  section: z.string().trim().min(1),
  id: z.string().trim().min(3).max(40).regex(/^[A-Za-z0-9/-]+$/, 'ID may only contain letters, digits, / and -'),
  name: z.string().trim().min(1).max(120),
  sectionSource: z.string().optional(),
});
export type RosterRow = z.infer<typeof rosterRowSchema>;

/** Sources whose section came straight from the class list. Anything else is flagged for admin review. */
const CONFIRMED_SECTION_SOURCES = new Set(['sheet', 'sheet-note']);

export function sectionKey(program: string, year: number, name: string): string {
  return `${program.trim().toUpperCase()}|${year}|${name.trim().toUpperCase()}`;
}

export interface StructureResult {
  collegeId: string;
  academicYearId: string;
  semesterIdByNumber: Map<number, string>;
  sectionIdByKey: Map<string, string>;
  report: { created: Record<string, number>; updated: Record<string, number> };
}

type Tx = any;

function bump(counter: Record<string, number>, key: string) {
  counter[key] = (counter[key] ?? 0) + 1;
}

export async function applyCollegeStructure(tx: Tx, structure: CollegeStructure, options: { collegeId?: string | undefined } = {}): Promise<StructureResult> {
  const created: Record<string, number> = {};
  const updated: Record<string, number> = {};

  let college = options.collegeId
    ? await tx.select().from(institutions).where(eq(institutions.id, options.collegeId)).get()
    : await tx.select().from(institutions).where(eq(institutions.code, structure.college.code)).get();
  if (college && college.code !== structure.college.code) {
    throw new Error(`College ${college.id} has code ${college.code}, expected ${structure.college.code}`);
  }
  if (!college) {
    college = { id: options.collegeId ?? randomUUID() };
    await tx.insert(institutions).values({ id: college.id, code: structure.college.code, name: structure.college.name, city: structure.college.city ?? null });
    bump(created, 'college');
  }
  const collegeId: string = college.id;

  let year = await tx.select().from(academicYears).where(and(eq(academicYears.institutionId, collegeId), eq(academicYears.label, structure.academicYear.label))).get();
  if (!year) {
    year = { id: randomUUID() };
    await tx.insert(academicYears).values({ id: year.id, institutionId: collegeId, ...structure.academicYear, isCurrent: true });
    bump(created, 'academicYear');
  }
  const academicYearId: string = year.id;

  const existingSemesters: (typeof semesters.$inferSelect)[] = await tx.select().from(semesters).where(eq(semesters.academicYearId, academicYearId));
  const semesterIdByNumber = new Map(existingSemesters.map((row) => [row.number, row.id]));
  const newSemesters: (typeof semesters.$inferInsert)[] = [];
  for (const sem of structure.semesters) {
    if (semesterIdByNumber.has(sem.number)) continue;
    const id = randomUUID();
    newSemesters.push({ id, academicYearId, number: sem.number, label: sem.label, isCurrent: sem.isCurrent });
    semesterIdByNumber.set(sem.number, id);
    bump(created, 'semesters');
  }
  await insertInBatches(semesters, newSemesters, (batch) => tx.insert(semesters).values(batch));

  const existingDepartments: (typeof departments.$inferSelect)[] = await tx.select().from(departments).where(eq(departments.institutionId, collegeId));
  const departmentIdByCode = new Map(existingDepartments.map((row) => [row.code, row.id]));
  const newDepartments: (typeof departments.$inferInsert)[] = [];
  for (const dept of structure.departments) {
    if (departmentIdByCode.has(dept.code)) continue;
    const id = randomUUID();
    newDepartments.push({ id, institutionId: collegeId, code: dept.code, name: dept.name });
    departmentIdByCode.set(dept.code, id);
    bump(created, 'departments');
  }
  await insertInBatches(departments, newDepartments, (batch) => tx.insert(departments).values(batch));

  // A programme code is unique within its department, not across the college.
  const programKey = (departmentId: string, code: string) => `${departmentId}|${code}`;
  const existingPrograms = await selectInBatches([...departmentIdByCode.values()], (batch): Promise<(typeof programs.$inferSelect)[]> =>
    tx.select().from(programs).where(inArray(programs.departmentId, batch)));
  const programIdByKey = new Map(existingPrograms.map((row) => [programKey(row.departmentId, row.code), row.id]));
  const programIdByCode = new Map<string, string>();
  const newPrograms: (typeof programs.$inferInsert)[] = [];
  for (const program of structure.programs) {
    const departmentId = departmentIdByCode.get(program.departmentCode)!;
    const key = programKey(departmentId, program.code);
    let id = programIdByKey.get(key);
    if (!id) {
      id = randomUUID();
      newPrograms.push({
        id, departmentId, code: program.code, name: program.name, level: program.level, durationSemesters: program.durationSemesters,
      });
      programIdByKey.set(key, id);
      bump(created, 'programs');
    }
    programIdByCode.set(program.code, id);
  }
  await insertInBatches(programs, newPrograms, (batch) => tx.insert(programs).values(batch));

  const classKey = (programId: string, semesterId: string, name: string) => `${programId}|${semesterId}|${name}`;
  const existingSections: (typeof sections.$inferSelect)[] = await tx.select().from(sections).where(eq(sections.academicYearId, academicYearId));
  const sectionByClass = new Map(existingSections.map((row) => [classKey(row.programId, row.semesterId, row.name), row]));
  const sectionIdByKey = new Map<string, string>();
  const changedSections: (typeof sections.$inferInsert)[] = [];
  for (const section of structure.sections) {
    const programId = programIdByCode.get(section.program)!;
    const semesterId = semesterIdByNumber.get(structure.yearToSemester[String(section.year)]!)!;
    const row = sectionByClass.get(classKey(programId, semesterId, section.name));
    const id = row?.id ?? randomUUID();
    sectionIdByKey.set(sectionKey(section.program, section.year, section.name), id);
    if (row && row.room === section.room && row.floor === section.floor) continue;
    // For an existing class this row collides on the unique class index below, so only its room and floor change.
    changedSections.push({ id: row ? randomUUID() : id, programId, academicYearId, semesterId, name: section.name, room: section.room, floor: section.floor });
    if (row) bump(updated, 'sectionRooms');
    else bump(created, 'sections');
  }
  await insertInBatches(sections, changedSections, (batch) => tx.insert(sections).values(batch).onConflictDoUpdate({
    target: [sections.programId, sections.academicYearId, sections.semesterId, sections.name],
    set: { room: sql`excluded.room`, floor: sql`excluded.floor` },
  }));

  return { collegeId, academicYearId, semesterIdByNumber, sectionIdByKey, report: { created, updated } };
}

export interface RosterReport {
  total: number;
  createdStudents: number;
  alreadyPresent: number;
  enrolled: number;
  needsReview: number;
  bySection: Record<string, number>;
  errors: { row: number; id?: string; message: string }[];
}

/**
 * Adds students with their number and name only. No email is stored: each student
 * binds a personal email when they sign up, and the class teacher approves it.
 */
export async function importRoster(tx: Tx, structure: CollegeStructure, setup: StructureResult, rawRows: unknown[]): Promise<RosterReport> {
  const report: RosterReport = { total: rawRows.length, createdStudents: 0, alreadyPresent: 0, enrolled: 0, needsReview: 0, bySection: {}, errors: [] };
  const seenIds = new Set<string>();
  const parsedRows = rawRows.map((row) => rosterRowSchema.safeParse(row));
  const numbers = [...new Set(parsedRows.flatMap((parsed) => (parsed.success ? [parsed.data.id.toUpperCase()] : [])))];

  const knownStudents = await selectInBatches(numbers, (batch): Promise<{ id: string; number: string; collegeId: string | null }[]> =>
    tx.select({ id: students.id, number: students.studentId, collegeId: users.collegeId })
      .from(students).leftJoin(users, eq(students.userId, users.id)).where(inArray(students.studentId, batch)));
  const studentByNumber = new Map(knownStudents.map((row) => [row.number, row]));
  const accounts = await selectInBatches(numbers, (batch): Promise<{ number: string }[]> =>
    tx.select({ number: users.institutionId }).from(users).where(inArray(users.institutionId, batch)));
  const accountNumbers = new Set(accounts.map((row) => row.number));
  const activeEnrollments = await selectInBatches(knownStudents.map((row) => row.id), (batch): Promise<{ studentId: string; needsReview: boolean }[]> =>
    tx.select({ studentId: enrollments.studentId, needsReview: enrollments.needsReview }).from(enrollments).where(and(
      inArray(enrollments.studentId, batch), eq(enrollments.academicYearId, setup.academicYearId), eq(enrollments.status, 'ACTIVE'),
    )));
  const enrollmentByStudent = new Map(activeEnrollments.map((row) => [row.studentId, row]));

  const newUsers: (typeof users.$inferInsert)[] = [];
  const newStudents: (typeof students.$inferInsert)[] = [];
  const newEnrollments: (typeof enrollments.$inferInsert)[] = [];

  for (let index = 0; index < parsedRows.length; index++) {
    const parsed = parsedRows[index]!;
    if (!parsed.success) {
      report.errors.push({ row: index + 1, message: parsed.error.issues[0]?.message ?? 'Invalid row' });
      continue;
    }
    const row = parsed.data;
    const studentNumber = row.id.toUpperCase();
    if (seenIds.has(studentNumber)) {
      report.errors.push({ row: index + 1, id: studentNumber, message: 'Duplicate number in this file' });
      continue;
    }
    seenIds.add(studentNumber);

    const key = sectionKey(row.program, row.year, row.section);
    const sectionId = setup.sectionIdByKey.get(key);
    const semesterNumber = structure.yearToSemester[String(row.year)];
    const semesterId = semesterNumber === undefined ? undefined : setup.semesterIdByNumber.get(semesterNumber);
    if (!sectionId || !semesterId) {
      report.errors.push({ row: index + 1, id: studentNumber, message: `No class ${key} in the structure` });
      continue;
    }

    const known = studentByNumber.get(studentNumber);
    let studentRowId = known?.id;
    if (known) {
      if (known.collegeId && known.collegeId !== setup.collegeId) {
        report.errors.push({ row: index + 1, id: studentNumber, message: 'Number belongs to another college' });
        continue;
      }
      report.alreadyPresent++;
    } else if (accountNumbers.has(studentNumber)) {
      report.errors.push({ row: index + 1, id: studentNumber, message: 'Number is already used by a non-student account' });
      continue;
    }
    if (!studentRowId) {
      const userId = randomUUID();
      studentRowId = randomUUID();
      newUsers.push({ id: userId, role: 'STUDENT', institutionId: studentNumber, collegeId: setup.collegeId, contactEmail: null });
      newStudents.push({ id: studentRowId, userId, studentId: studentNumber, fullName: row.name, contactEmail: '' });
      report.createdStudents++;
    }

    const needsReview = !CONFIRMED_SECTION_SOURCES.has(row.sectionSource ?? 'sheet');
    const existingEnrollment = enrollmentByStudent.get(studentRowId);
    if (!existingEnrollment) {
      newEnrollments.push({
        id: randomUUID(), studentId: studentRowId, sectionId, academicYearId: setup.academicYearId, semesterId, needsReview,
      });
      report.enrolled++;
    }
    // An existing enrollment is never moved here: admins move students in the app.
    if (existingEnrollment?.needsReview ?? needsReview) report.needsReview++;
    bump(report.bySection, key);
  }

  await insertInBatches(users, newUsers, (batch) => tx.insert(users).values(batch));
  await insertInBatches(students, newStudents, (batch) => tx.insert(students).values(batch));
  await insertInBatches(enrollments, newEnrollments, (batch) => tx.insert(enrollments).values(batch));

  if (report.createdStudents || report.enrolled) {
    await tx.insert(auditLogs).values({
      id: randomUUID(), action: 'ROSTER_IMPORTED_BY_OPERATOR', collegeId: setup.collegeId,
      details: JSON.stringify({ total: report.total, created: report.createdStudents, enrolled: report.enrolled, needsReview: report.needsReview }),
    });
  }
  return report;
}
