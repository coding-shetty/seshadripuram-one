import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '../src/db';
import { enrollments, sections, students, users } from '../src/db/schema';
import { applyCollegeStructure, collegeStructureSchema, importRoster } from '../src/services/collegeSetup';
import { resetAllTables } from './helpers/cleanDb';

const structure = collegeStructureSchema.parse(JSON.parse(
  readFileSync(path.join(__dirname, '../data/seshadripuram-college-2026-27.json'), 'utf8'),
));

// Synthetic roster: no real student data in tests.
const roster = [
  { year: 1, program: 'BBA', section: 'A', id: '26SDC0001', name: 'Test Student One', sectionSource: 'sheet' },
  { year: 2, program: 'BCA', section: 'C', id: 'u18gh25s0002', name: 'Test Student Two', sectionSource: 'inferred-from-id' },
  { year: 3, program: 'BCA', section: 'A', id: 'U18GH24S0003', name: 'Test Student Three', sectionSource: 'sheet-note' },
];

beforeEach(resetAllTables);

describe('college structure setup', () => {
  it('creates every class from the classroom allotment with its room', async () => {
    const result = await db.transaction((tx) => applyCollegeStructure(tx, structure));
    expect(result.sectionIdByKey.size).toBe(42);
    expect(result.report.created).toMatchObject({ college: 1, academicYear: 1, semesters: 3, departments: 3, programs: 5, sections: 42 });
    const bca2a = await db.select().from(sections).where(eq(sections.id, result.sectionIdByKey.get('BCA|2|A')!)).get();
    expect(bca2a).toMatchObject({ room: 'N203', floor: 'BCA Block, 2nd Floor' });
  });

  it('is idempotent and updates a changed room', async () => {
    await db.transaction((tx) => applyCollegeStructure(tx, structure));
    const moved = { ...structure, sections: structure.sections.map((s) => (s.program === 'BBA' && s.year === 1 && s.name === 'A' ? { ...s, room: '999' } : s)) };
    const second = await db.transaction((tx) => applyCollegeStructure(tx, moved));
    expect(second.report.created).toEqual({});
    expect(second.report.updated).toEqual({ sectionRooms: 1 });
  });

  it('rejects a structure that references an unknown programme', () => {
    const bad = { ...structure, sections: [...structure.sections, { program: 'MBA', year: 1, name: 'A', room: '1', floor: 'G' }] };
    expect(collegeStructureSchema.safeParse(bad).success).toBe(false);
  });
});

describe('roster import', () => {
  it('adds students with number and name only, flagging inferred sections', async () => {
    const report = await db.transaction(async (tx) => {
      const setup = await applyCollegeStructure(tx, structure);
      return importRoster(tx, structure, setup, roster);
    });
    expect(report).toMatchObject({ total: 3, createdStudents: 3, enrolled: 3, needsReview: 1, errors: [] });

    const two = await db.select().from(students).where(eq(students.studentId, 'U18GH25S0002')).get();
    expect(two).toMatchObject({ fullName: 'Test Student Two', contactEmail: '' });
    const user = await db.select().from(users).where(eq(users.id, two!.userId!)).get();
    expect(user).toMatchObject({ role: 'STUDENT', accountStatus: 'PRE_PROVISIONED', contactEmail: null });
    expect(user!.collegeId).toBeTruthy();
    const enrollment = await db.select().from(enrollments).where(eq(enrollments.studentId, two!.id)).get();
    expect(enrollment!.needsReview).toBe(true);
  });

  it('does not duplicate students when run twice', async () => {
    for (let i = 0; i < 2; i++) {
      await db.transaction(async (tx) => importRoster(tx, structure, await applyCollegeStructure(tx, structure), roster));
    }
    expect((await db.select().from(students)).length).toBe(3);
    expect((await db.select().from(enrollments)).length).toBe(3);
  });

  it('reports bad rows and unknown classes', async () => {
    const report = await db.transaction(async (tx) => importRoster(tx, structure, await applyCollegeStructure(tx, structure), [
      { year: 1, program: 'BBA', section: 'Z', id: '26SDC0009', name: 'X' },
      { year: 1, program: 'BBA', section: 'A', id: 'bad id!', name: 'Y' },
      roster[0], roster[0],
    ]));
    expect(report.errors.map((e) => e.row)).toEqual([1, 2, 4]);
  });
});
