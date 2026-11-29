Phase 1.5 moves iQuote industry-pack definitions into PostgreSQL for superadmin management.
Added IndustryPack, IndustryPackItem, and IndustryPackTemplate Prisma models.
Added migration SQL at api/prisma/migrations/20261130020000_industry_pack_tables/migration.sql.
The migration is not applied: PostgreSQL at localhost:5432 is unreachable and Docker Desktop is not running.
Added an idempotent seed script and the api command `npm run seed:industry-packs`.
The seed imports all 16 legacy packs and preserves existing admin edits when rerun.
Industry-pack lookup now reads active pack data from the database and retains legacy/general fallbacks.
Added public industry-type and audited superadmin pack/item management APIs.
Signup and workspace settings load active options dynamically, with hardcoded options as fallback; the superadmin Settings page now has an Industry packs editor.
Prisma validation, API TypeScript, web TypeScript, and all 174 existing API tests passed.
