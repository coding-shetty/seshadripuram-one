import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../db';
import { departments, programs, sections, semesters, teachers, users } from '../db/schema';
import type { AppRole } from './tokenService';

/**
 * Who looks after a class: its class teacher, and the HOD of its department
 * (who covers when the class teacher is unavailable). Admins cover every class
 * in their college.
 */
export interface SupervisionScope {
  collegeId: string;
  teacherId: string | null;
  /** Sections the caller may approve for. */
  sectionIds: Set<string>;
  /** Sections where the caller is the class teacher (subset of sectionIds). */
  classTeacherOf: Set<string>;
  /** Departments where the caller is HOD. */
  hodOf: Set<string>;
  isAdmin: boolean;
}

export async function resolveSupervisionScope(userId: string, role: AppRole): Promise<SupervisionScope | null> {
  const account = await db.select().from(users).where(eq(users.id, userId)).get();
  if (!account?.collegeId) return null;
  const collegeId = account.collegeId;

  const collegeSections = await db.select({ id: sections.id, departmentId: departments.id, classTeacherId: sections.classTeacherId })
    .from(sections)
    .innerJoin(programs, eq(sections.programId, programs.id))
    .innerJoin(departments, eq(programs.departmentId, departments.id))
    .where(and(eq(departments.institutionId, collegeId), eq(sections.isActive, true)));

  if (role === 'ADMIN') {
    return {
      collegeId, teacherId: null, isAdmin: true,
      sectionIds: new Set(collegeSections.map((s) => s.id)), classTeacherOf: new Set(), hodOf: new Set(),
    };
  }
  if (role !== 'TEACHER') return null;

  const teacher = await db.select().from(teachers).where(eq(teachers.userId, userId)).get();
  if (!teacher?.isActive) return null;
  const hodDepartments = await db.select({ id: departments.id }).from(departments)
    .where(and(eq(departments.institutionId, collegeId), eq(departments.hodTeacherId, teacher.id)));
  const hodOf = new Set(hodDepartments.map((d) => d.id));
  const classTeacherOf = new Set(collegeSections.filter((s) => s.classTeacherId === teacher.id).map((s) => s.id));
  const sectionIds = new Set(collegeSections.filter((s) => classTeacherOf.has(s.id) || hodOf.has(s.departmentId)).map((s) => s.id));
  return { collegeId, teacherId: teacher.id, isAdmin: false, sectionIds, classTeacherOf, hodOf };
}

export interface ClassInfo {
  sectionId: string;
  label: string;
  programCode: string;
  semesterNumber: number;
  sectionName: string;
  room: string | null;
  floor: string | null;
  departmentId: string;
}

/** Human labels such as "BCA · Sem 3 · B" for a set of sections. */
export async function describeSections(sectionIds: string[]): Promise<Map<string, ClassInfo>> {
  const result = new Map<string, ClassInfo>();
  if (!sectionIds.length) return result;
  const rows = await db.select({
    sectionId: sections.id, sectionName: sections.name, room: sections.room, floor: sections.floor,
    programCode: programs.code, programName: programs.name, semesterNumber: semesters.number, departmentId: programs.departmentId,
  })
    .from(sections)
    .innerJoin(programs, eq(sections.programId, programs.id))
    .innerJoin(semesters, eq(sections.semesterId, semesters.id))
    .where(inArray(sections.id, sectionIds));
  for (const row of rows) {
    result.set(row.sectionId, {
      sectionId: row.sectionId,
      label: `${row.programName} · Sem ${row.semesterNumber} · ${row.sectionName}`,
      programCode: row.programCode,
      semesterNumber: row.semesterNumber,
      sectionName: row.sectionName,
      room: row.room,
      floor: row.floor,
      departmentId: row.departmentId,
    });
  }
  return result;
}
