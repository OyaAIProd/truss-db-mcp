import { runQueryEvals } from './eval-query.js';

console.log('========================================');
console.log('  Database Query MCP -- Evaluation Suite');
console.log('========================================\n');

// ── Query Evals ─────────────────────────────────────────────────────

console.log('--- Query & Schema Evals ---\n');

const queryResults = runQueryEvals();

for (const r of queryResults.results) {
  const icon = r.passed ? 'PASS' : 'FAIL';
  console.log(`  [${icon}] ${r.name}`);
  console.log(`         ${r.details}`);
}

console.log(`\n  Query: ${queryResults.passed}/${queryResults.passed + queryResults.failed} passed\n`);

// ── Summary ─────────────────────────────────────────────────────────

const totalPassed = queryResults.passed;
const totalFailed = queryResults.failed;
const total = totalPassed + totalFailed;

console.log('========================================');
console.log(`  TOTAL: ${totalPassed}/${total} passed`);

if (totalFailed > 0) {
  console.log(`  ${totalFailed} failure(s)`);
}

console.log('========================================');

process.exit(totalFailed > 0 ? 1 : 0);
