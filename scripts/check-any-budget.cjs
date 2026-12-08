#!/usr/bin/env node
/**
 * Enforces the explicit-`any` budget (a ratchet).
 *
 * `@typescript-eslint/no-explicit-any` is intentionally disabled in
 * eslint.config.cjs while the backlog is paid down, so this script forces the
 * rule back on and compares the total violation count against
 * scripts/any-budget.json.
 *
 * - Fails when the count is above the budget.
 * - Prints a hint when the count is below the budget.
 * - `node scripts/check-any-budget.cjs --update` rewrites the budget.
 *
 * Never raise the budget to make a change pass; fix the `any` or split the
 * work so the ratchet only moves down.
 */
const fs = require('fs');
const path = require('path');
const { ESLint } = require('eslint');

const REPO_ROOT = path.resolve(__dirname, '..');
const BUDGET_PATH = path.join(__dirname, 'any-budget.json');
const RULE = '@typescript-eslint/no-explicit-any';

async function main() {
  const update = process.argv.includes('--update');

  const eslint = new ESLint({
    cwd: REPO_ROOT,
    overrideConfig: { rules: { [RULE]: 'error' } },
  });

  const results = await eslint.lintFiles(['.']);
  const offenders = [];
  let total = 0;

  for (const result of results) {
    const count = result.messages.filter((message) => message.ruleId === RULE).length;
    if (count === 0) continue;

    offenders.push({
      file: path.relative(REPO_ROOT, result.filePath).replace(/\\/g, '/'),
      count,
    });
    total += count;
  }

  offenders.sort((a, b) => b.count - a.count || a.file.localeCompare(b.file));

  if (update) {
    const next = { max: total, updatedAt: new Date().toISOString().slice(0, 10) };
    fs.writeFileSync(BUDGET_PATH, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
    console.log(`explicit any budget updated to ${total}`);
    return;
  }

  const budget = JSON.parse(fs.readFileSync(BUDGET_PATH, 'utf8'));
  console.log(`explicit any: ${total} (budget ${budget.max})`);

  if (total > budget.max) {
    console.error(`\n${total - budget.max} explicit any over budget. Top offenders:`);
    for (const offender of offenders.slice(0, 15)) {
      console.error(`  ${String(offender.count).padStart(4)}  ${offender.file}`);
    }
    console.error(
      '\nRemove the `any` (prefer a precise type or `unknown` plus a narrowing helper).',
    );
    process.exitCode = 1;
    return;
  }

  if (total < budget.max) {
    console.log(`The budget can be lowered to ${total}: npm run lint:any -- --update`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
