import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { insertInBatches, selectInBatches } from '../db/batch';
import { auditLogs, importJobs, institutions, students, teachers, users } from '../db/schema';
import { isCommitSupported, type ImportEntity, type SupportedImportEntity } from './importValidation';

export { isCommitSupported };

export class ImportCommitError extends Error {
  constructor(
    public readonly code: 'UNSUPPORTED_ENTITY' | 'INVALID_PREVIEW' | 'CONFLICT',
    message: string,
    public readonly rowNumber?: number,
    public readonly fields?: string[]
  ) {
    super(message);
  }
}

type ImportRow = Record<string, unknown>;

function value(row: ImportRow, field: string): string {
  return String(row[field] ?? '').trim();
}

export async function commitImport(tx: any, entity: ImportEntity, rows: ImportRow[], collegeId?: string): Promise<number> {
  if (!isCommitSupported(entity)) {
    throw new ImportCommitError('UNSUPPORTED_ENTITY', `Commit is not implemented for ${entity}; preview only is available`);
  }

  if (entity === 'institutions') {
    const codes = rows.map((row) => value(row, 'code'));
    const existing = await selectInBatches(codes, (batch): Promise<{ code: string }[]> =>
      tx.select({ code: institutions.code }).from(institutions).where(inArray(institutions.code, batch)));
    const takenCodes = new Set(existing.map((row) => row.code));

    const newInstitutions = rows.map((row, i) => {
      const code = codes[i]!;
      if (takenCodes.has(code)) {
        throw new ImportCommitError('CONFLICT', `Institution code ${code} already exists`, i + 1, ['code']);
      }
      takenCodes.add(code); // also catches a repeat later in the same file
      return { id: randomUUID(), code, name: value(row, 'name'), city: value(row, 'city') || null };
    });
    await insertInBatches(institutions, newInstitutions, (batch) => tx.insert(institutions).values(batch));
    return rows.length;
  }

  const idField = entity === 'students' ? 'studentId' : 'employeeId';
  const label = entity === 'students' ? 'Student ID' : 'Employee ID';
  const role = entity === 'students' ? 'STUDENT' : 'TEACHER';
  const loginIds = rows.map((row) => value(row, idField));

  const people = await selectInBatches(loginIds, (batch): Promise<{ loginId: string }[]> => (entity === 'students'
    ? tx.select({ loginId: students.studentId }).from(students).where(inArray(students.studentId, batch))
    : tx.select({ loginId: teachers.employeeId }).from(teachers).where(inArray(teachers.employeeId, batch))));
  const accounts = await selectInBatches(loginIds, (batch): Promise<{ loginId: string }[]> =>
    tx.select({ loginId: users.institutionId }).from(users).where(inArray(users.institutionId, batch)));
  const takenIds = new Set(people.map((row) => row.loginId));
  const takenLogins = new Set(accounts.map((row) => row.loginId));

  // Check every row before writing any, so a conflict names the exact row.
  const records = rows.map((row, i) => {
    const loginId = loginIds[i]!;
    if (takenIds.has(loginId)) throw new ImportCommitError('CONFLICT', `${label} ${loginId} already exists`, i + 1, [idField]);
    if (takenLogins.has(loginId)) throw new ImportCommitError('CONFLICT', `User with ID ${loginId} already exists`, i + 1, [idField]);
    takenIds.add(loginId); // also catches a repeat later in the same file
    return { userId: randomUUID(), loginId, fullName: value(row, 'fullName'), contactEmail: value(row, 'contactEmail') };
  });

  await insertInBatches(users, records.map(({ userId, loginId, contactEmail }) => ({
    id: userId, role, institutionId: loginId, collegeId: collegeId ?? null, contactEmail,
  })), (batch) => tx.insert(users).values(batch));

  if (entity === 'students') {
    await insertInBatches(students, records.map(({ userId, loginId, fullName, contactEmail }) => ({
      id: randomUUID(), userId, studentId: loginId, fullName, contactEmail,
    })), (batch) => tx.insert(students).values(batch));
  } else {
    await insertInBatches(teachers, records.map(({ userId, loginId, fullName, contactEmail }) => ({
      id: randomUUID(), userId, employeeId: loginId, fullName, contactEmail,
    })), (batch) => tx.insert(teachers).values(batch));
  }
  return rows.length;
}

export async function markImportCommitted(tx: any, jobId: string, actorUserId: string, entity: ImportEntity, count: number, collegeId?: string): Promise<void> {
  await tx.update(importJobs).set({
    status: 'COMMITTED',
    payloadJson: null,
    purgedAt: new Date().toISOString(),
  }).where(and(eq(importJobs.id, jobId), eq(importJobs.actorUserId, actorUserId)));
  await tx.insert(auditLogs).values({
    id: randomUUID(),
    action: 'ACADEMIC_IMPORT_COMMITTED',
    collegeId: collegeId ?? null,
    details: JSON.stringify({ jobId, entity, rows: count, actorUserId }),
  });
}
