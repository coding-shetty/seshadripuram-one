import 'dotenv/config';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { db, closeDatabase } from '../db';
import { applyCollegeStructure, collegeStructureSchema, importRoster } from '../services/collegeSetup';

/**
 * Sets up a college's structure (and optionally its student roster).
 *
 *   npm run college:setup -- --structure data/seshadripuram-college-2026-27.json
 *   npm run college:setup -- --structure data/... --roster ../private-data/students-2026-27-odd.json
 *   ...add --commit to write. Without it, nothing is saved (dry run).
 *
 * Optional env: COLLEGE_ID to pin the college's database ID.
 * The roster file holds personal data: keep it in private-data/, never in Git.
 */

class DryRunRollback extends Error {}

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main() {
  const structurePath = arg('structure');
  if (!structurePath) throw new Error('Pass --structure <file>');
  const rosterPath = arg('roster');
  const commit = process.argv.includes('--commit');

  const structure = collegeStructureSchema.parse(JSON.parse(readFileSync(path.resolve(structurePath), 'utf8')));
  const roster = rosterPath ? JSON.parse(readFileSync(path.resolve(rosterPath), 'utf8')) : undefined;
  if (roster !== undefined && !Array.isArray(roster)) throw new Error('Roster file must be a JSON array');

  let summary: Record<string, unknown> = {};
  try {
    await db.transaction(async (tx) => {
      const setup = await applyCollegeStructure(tx, structure, { collegeId: process.env.COLLEGE_ID?.trim() || undefined });
      summary = { collegeId: setup.collegeId, sections: setup.sectionIdByKey.size, ...setup.report };
      if (roster) {
        const report = await importRoster(tx, structure, setup, roster);
        summary.roster = report;
        if (report.errors.length) {
          throw new Error(`Roster has ${report.errors.length} problem row(s); nothing was saved:\n${JSON.stringify(report.errors.slice(0, 20), null, 2)}`);
        }
      }
      if (!commit) throw new DryRunRollback();
    });
  } catch (error) {
    if (!(error instanceof DryRunRollback)) throw error;
  }

  console.info(JSON.stringify(summary, null, 2));
  console.info(commit ? 'Saved.' : 'Dry run only: nothing was saved. Re-run with --commit to save.');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'College setup failed');
  process.exitCode = 1;
}).finally(closeDatabase);
