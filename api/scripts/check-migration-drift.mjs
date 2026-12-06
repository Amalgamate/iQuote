#!/usr/bin/env node
/**
 * Migration drift check.
 *
 * Replays prisma/migrations into an empty shadow database and compares the
 * result against prisma/schema.prisma. Exits non-zero when they disagree.
 *
 * Why this exists: production's schema was originally created with `prisma db
 * push`, so the baseline migrations were stamped into _prisma_migrations by hand
 * instead of being executed. `prisma migrate status` only compares recorded
 * names against the folder, so it happily reported "up to date" while two
 * partial unique indexes guarding payment paths were missing. This script
 * compares actual objects, which is the only check that would have caught it.
 *
 * Known noise: Prisma emits a DROP CONSTRAINT / ADD CONSTRAINT pair for most
 * foreign keys even when the definition is unchanged, because constraint
 * ordering in the shadow database differs from the schema's. Those pairs are
 * filtered out; anything else is treated as real drift.
 */

import { execFileSync } from 'node:child_process'

const SHADOW_URL =
  process.env.SHADOW_DATABASE_URL ??
  'postgresql://shadow:shadow@localhost:5599/shadow'

const run = (args) =>
  execFileSync('npx', ['prisma', ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    // Windows resolves npx through npx.cmd, which only works with a shell.
    shell: process.platform === 'win32',
  })

function main() {
  // 1. The schema must at least parse.
  try {
    run(['validate', '--schema', 'prisma/schema.prisma'])
  } catch (error) {
    console.error('prisma validate failed:\n' + (error.stderr || error.message))
    process.exit(1)
  }

  // 2. Diff the migration history against the datamodel.
  let script
  try {
    script = run([
      'migrate',
      'diff',
      '--from-migrations',
      'prisma/migrations',
      '--to-schema-datamodel',
      'prisma/schema.prisma',
      '--shadow-database-url',
      SHADOW_URL,
      '--script',
    ])
  } catch (error) {
    console.error(
      'prisma migrate diff failed (is the shadow database reachable?):\n' +
        (error.stderr || error.message)
    )
    process.exit(1)
  }

  const statements = script
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('--'))

  // 3. Drop FK drop/add pairs — same definition, different ordering.
  const drops = new Set()
  const adds = new Set()
  for (const statement of statements) {
    const drop = statement.match(/^ALTER TABLE "(.+?)" DROP CONSTRAINT "(.+?)";$/)
    if (drop) drops.add(`${drop[1]}|${drop[2]}`)
    const add = statement.match(
      /^ALTER TABLE "(.+?)" ADD CONSTRAINT "(.+?)" FOREIGN KEY/
    )
    if (add) adds.add(`${add[1]}|${add[2]}`)
  }

  const realDrift = statements.filter((statement) => {
    const drop = statement.match(/^ALTER TABLE "(.+?)" DROP CONSTRAINT "(.+?)";$/)
    if (drop) return !adds.has(`${drop[1]}|${drop[2]}`)
    const add = statement.match(
      /^ALTER TABLE "(.+?)" ADD CONSTRAINT "(.+?)" FOREIGN KEY/
    )
    if (add) return !drops.has(`${add[1]}|${add[2]}`)
    return true
  })

  if (realDrift.length === 0) {
    console.log('No schema drift: migrations match prisma/schema.prisma.')
    return
  }

  console.error(
    `Schema drift detected — ${realDrift.length} statement(s) would be needed to\n` +
      'bring the migration history in line with prisma/schema.prisma:\n'
  )
  for (const statement of realDrift) console.error('  ' + statement)
  console.error(
    '\nFix: add a migration capturing these changes, or remove them from the schema.\n' +
      'Partial indexes (WHERE clauses) need hand-written SQL — prisma db push drops them.'
  )
  process.exit(1)
}

main()
