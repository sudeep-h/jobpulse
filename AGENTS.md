# JobPulse — Agent Rules & Engineering Guidelines

## Product
- **JobPulse**: India-first IT job-market intelligence platform featuring:
  - ATS job discovery (ingested from public company ATS feeds, e.g., Greenhouse, Lever, Ashby, etc.)
  - Deterministic resume matching (transparent, reproducible skill/experience/keyword scoring without fabricated scores)
  - Learning roadmaps tailored to skill gaps
  - Application tracker for managing job pipelines

## $0 Free-Tier Stack
- **Frontend & Full-Stack Framework**: Next.js (App Router, TypeScript, Tailwind CSS, Recharts, TanStack Query)
- **Database & ORM**: PostgreSQL on Neon with Prisma ORM
- **Authentication**: Auth.js v5 (Google OAuth)
- **File Storage**: Cloudflare R2 (private signed URLs for resumes)
- **Hosting**: Vercel Hobby tier
- **Scheduled Ingestion**: GitHub Actions for scheduled ATS job ingestion

## Strict Rules
1. **Secrets & Environment Variables**: Never commit `.env`, `.env.local`, or any real secrets, API keys, OAuth credentials, or database URLs. Keep `.env.example` placeholder-only.
2. **Data Integrity & No Fabrication**: Never fabricate live jobs, salaries, or match scores. All job listings must originate from verified ATS ingestion or explicitly labeled seed/fixture data; all match scores must come from deterministic scoring logic.
3. **Database Hygiene**: Keep Prisma migrations (`prisma/migrations/`) and seed data (`prisma/seed.ts`) strictly separate. Never mix seed inserts into schema migrations.
4. **Authorization & Ownership**: Enforce server-side user ownership checks (`session.user.id === resource.userId`) on every private resource (resumes, signed R2 URLs, match runs, saved roadmaps, job applications, and profile settings).
5. **Pre-Commit Verification**: Run `npm run lint` and `npm run build` and confirm both pass before every commit.
6. **Commit Convention**: Use [Conventional Commits](https://www.conventionalcommits.org/) (e.g., `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
