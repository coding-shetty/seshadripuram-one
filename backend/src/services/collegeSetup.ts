import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  academicYears, auditLogs, departments, enrollments, institutions, programs, sections, semesters, students, users,
} from '../db/schema';

/**
 * Operator-only setup of a college's academic structure and its student roster.
 * Every step is idempotent: running it twice changes nothing the second time.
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

  const semesterIdByNumber = new Map<number, string>();
  for (const sem of structure.semesters) {
    let row = await tx.select().from(semesters).where(and(eq(semesters.academicYearId, academicYearId), eq(semesters.number, sem.number))).get();
    if (!row) {
      row = { id: randomUUID() };
      await tx.insert(semesters).values({ id: row.id, academicYearId, number: sem.number, label: sem.label, isCurrent: sem.isCurrent });
      bump(created, 'semesters');
    }
    semesterIdByNumber.set(sem.number, row.id);
  }

  const departmentIdByCode = new Map<string, string>();
  for (const dept of structure.departments) {
    let row = await tx.select().from(departments).where(and(eq(departments.institutionId, collegeId), eq(departments.code, dept.code))).get();
    if (!row) {
      row = { id: randomUUID() };
      await tx.insert(departments).values({ id: row.id, institutionId: collegeId, code: dept.code, name: dept.name });
      bump(created, 'departments');
    }
    departmentIdByCode.set(dept.code, row.id);
  }

  const programIdByCode = new Map<string, string>();
  for (const program of structure.programs) {
    const departmentId = departmentIdByCode.get(program.departmentCode)!;
    let row = await tx.select().from(programs).where(and(eq(programs.departmentId, departmentId), eq(programs.code, program.code))).get();
    if (!row) {
      row = { id: randomUUID() };
      await tx.insert(programs).values({
        id: row.id, departmentId, code: program.code, name: program.name, level: program.level, durationSemesters: program.durationSemesters,
      });
      bump(created, 'programs');
    }
    programIdByCode.set(program.code, row.id);
  }

  const sectionIdByKey = new Map<string, string>();
  for (const section of structure.sections) {
    const programId = programIdByCode.get(section.program)!;
    const semesterId = semesterIdByNumber.get(structure.yearToSemester[String(section.year)]!)!;
    const row = await tx.select().from(sections).where(and(
      eq(sections.programId, programId), eq(sections.academicYearId, academicYearId),
      eq(sections.semesterId, semesterId), eq(sections.name, section.name),
    )).get();
    if (!row) {
      const id = randomUUID();
      await tx.insert(sections).values({ id, programId, academicYearId, semesterId, name: section.name, room: section.room, floor: section.floor });
      sectionIdByKey.set(sectionKey(section.program, section.year, section.name), id);
      bump(created, 'sections');
    } else {
      if (row.room !== section.room || row.floor !== section.floor) {
        await tx.update(sections).set({ room: section.room, floor: section.floor }).where(eq(sections.id, row.id));
        bump(updated, 'sectionRooms');
      }
      sectionIdByKey.set(sectionKey(section.program, section.year, section.name), row.id);
    }
  }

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

  for (let index = 0; index < rawRows.length; index++) {
    const parsed = rosterRowSchema.safeParse(rawRows[index]);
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

    let student = await tx.select().from(students).where(eq(students.studentId, studentNumber)).get();
    if (student) {
      const owner = student.userId ? await tx.select().from(users).where(eq(users.id, student.userId)).get() : undefined;
      if (owner?.collegeId && owner.collegeId !== setup.collegeId) {
        report.errors.push({ row: index + 1, id: studentNumber, message: 'Number belongs to another college' });
        continue;
      }
      report.alreadyPresent++;
    } else {
      const clash = await tx.select({ id: users.id }).from(users).where(eq(users.institutionId, studentNumber)).get();
      if (clash) {
        report.errors.push({ row: index + 1, id: studentNumber, message: 'Number is already used by a non-student account' });
        continue;
      }
      const userId = randomUUID();
      student = { id: randomUUID(), userId };
      await tx.insert(users).values({ id: userId, role: 'STUDENT', institutionId: studentNumber, collegeId: setup.collegeId, contactEmail: null });
      await tx.insert(students).values({ id: student.id, userId, studentId: studentNumber, fullName: row.name, contactEmail: '' });
      report.createdStudents++;
    }

    const needsReview = !CONFIRMED_SECTION_SOURCES.has(row.sectionSource ?? 'sheet');
    const existingEnrollment = await tx.select().from(enrollments).where(and(
      eq(enrollments.studentId, student.id), eq(enrollments.academicYearId, setup.academicYearId), eq(enrollments.status, 'ACTIVE'),
    )).get();
    if (!existingEnrollment) {
      await tx.insert(enrollments).values({
        id: randomUUID(), studentId: student.id, sectionId, academicYearId: setup.academicYearId, semesterId, needsReview,
      });
      report.enrolled++;
    }
    // An existing enrollment is never moved here: admins move students in the app.
    if (existingEnrollment?.needsReview ?? needsReview) report.needsReview++;
    bump(report.bySection, key);
  }

  if (report.createdStudents || report.enrolled) {
    await tx.insert(auditLogs).values({
      id: randomUUID(), action: 'ROSTER_IMPORTED_BY_OPERATOR', collegeId: setup.collegeId,
      details: JSON.stringify({ total: report.total, created: report.createdStudents, enrolled: report.enrolled, needsReview: report.needsReview }),
    });
  }
  return report;
}
