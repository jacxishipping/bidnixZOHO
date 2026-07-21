---
name: reset-db
description: 'Reset the database, apply the latest Prisma migrations, and regenerate the Prisma Client.'
argument-hint: 'No arguments needed'
---

# Reset Database

## When to Use

- When the database schema changes.
- To reset the local database state during development.
- To generate the Prisma Client for the frontend and backend.

## Procedure

1. Use the terminal in the root workspace directory.
2. Run the `npm run prisma:migrate:dev` command to apply migrations to the local database.
3. Run the `npm run prisma:generate` command to ensure the Prisma Client is up to date.
4. If applicable, run the `npm run test` or `npm run backfill:phase1` selectively to re-seed or backfill data.

## Post-Run Checks

- Verify the database logs show migrations applied successfully.
- Ensure the Prisma Client regeneration succeeds without type errors.
