---
name: run-app
description: 'Start the Next.js frontend and NestJS backend servers concurrently for local development.'
argument-hint: 'No arguments needed'
---

# Run App

## When to Use

- Starting a fresh debugging or coding session.
- To start both the Next.js frontend and NestJS backend servers concurrently for local development.

## Procedure

1. Use the terminal in the root workspace directory.
2. Run the `npm run dev:all` command.
   - This executes `concurrently "npm run dev" "npm run backend:dev"`.
3. The Next.js frontend will run by default on port 3000.
4. The NestJS backend handles API requests (automatically started in watch mode).

## Post-Run Checks

- Verify both the Next.js and NestJS services start without compilation errors or port conflicts.
- Ensure the database (via Prisma) is successfully connected if the backend throws database connectivity errors.
