import { getTableColumns } from 'drizzle-orm';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';

/**
 * On Turso every statement is a network call, and an interactive transaction is
 * rolled back after 5 seconds. Bulk work must therefore use a few large
 * statements, never one per row.
 *
 * SQLite and libSQL allow 32,766 bound parameters per statement; staying well
 * below that leaves room for the other conditions in a query.
 */
export const MAX_BATCH_PARAMETERS = 8000;

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

/** Runs a query for a list of values, such as an `IN (...)` lookup, in as few statements as possible. */
export async function selectInBatches<V, R>(values: V[], query: (batch: V[]) => Promise<R[]>): Promise<R[]> {
  const rows: R[] = [];
  for (const batch of chunk(values, MAX_BATCH_PARAMETERS)) rows.push(...await query(batch));
  return rows;
}

/** Writes rows with multi-row statements. Call it inside a transaction so that all batches succeed or none do. */
export async function insertInBatches<T extends SQLiteTable>(
  table: T, rows: T['$inferInsert'][], insert: (batch: T['$inferInsert'][]) => PromiseLike<unknown>,
): Promise<void> {
  const rowsPerStatement = Math.floor(MAX_BATCH_PARAMETERS / Object.keys(getTableColumns(table)).length);
  for (const batch of chunk(rows, rowsPerStatement)) await insert(batch);
}
