import { db } from '../../src/db';

/** Turso rolls back an interactive transaction that stays open longer than this. */
const TURSO_TRANSACTION_LIMIT_MS = 5000;
/** SQLITE_MAX_VARIABLE_NUMBER in SQLite 3.32+ and libSQL. */
const SQLITE_PARAMETER_LIMIT = 32766;

export interface RemoteTransactions {
  /** Statements sent in each transaction, in order. Each one is a network call on Turso. */
  readonly statements: string[];
  readonly maxParameters: number;
  restore(): void;
}

/**
 * Makes transactions behave as they do over a network: every statement costs a
 * round trip, and the transaction expires after Turso's time limit. Time is
 * counted rather than waited for. The statements still run on real SQLite.
 */
export function simulateRemoteTransactions(options: { roundTripMs?: number; failOn?: RegExp } = {}): RemoteTransactions {
  const roundTripMs = options.roundTripMs ?? 50;
  const client = (db as any).$client;
  const original = client.transaction;
  const statements: string[] = [];
  let maxParameters = 0;

  client.transaction = async (...args: unknown[]) => {
    const tx = await original.apply(client, args);
    const execute = tx.execute.bind(tx);
    let elapsedMs = roundTripMs; // BEGIN
    tx.execute = async (statement: string | { sql: string; args?: unknown[] }) => {
      const sql = typeof statement === 'string' ? statement : statement.sql;
      const parameters = typeof statement === 'string' ? 0 : statement.args?.length ?? 0;
      statements.push(sql);
      maxParameters = Math.max(maxParameters, parameters);
      elapsedMs += roundTripMs;
      if (elapsedMs > TURSO_TRANSACTION_LIMIT_MS) throw new Error('Simulated Turso transaction timeout');
      if (parameters > SQLITE_PARAMETER_LIMIT) throw new Error('Too many SQL variables');
      if (options.failOn?.test(sql)) throw new Error('Simulated statement failure');
      return execute(statement);
    };
    return tx;
  };

  return {
    statements,
    get maxParameters() { return maxParameters; },
    restore() { client.transaction = original; },
  };
}
