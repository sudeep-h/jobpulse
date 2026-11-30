# JobPulse — Project Status

**Branch:** `feat/google-oauth-auth` (Auth.js v5 Google OAuth, Ownership Guards & User Profiles)  
**Last Updated:** 2026-12-01

---

## 1. Existing Implementation

The workspace (`~/Desktop/jobpulse`) has been bootstrapped with Next.js App Router + TypeScript + Tailwind CSS on Git branch `feat/milestone-1-foundation` and configured with the Milestone 1 foundation layer.

### Installed Packages (`package.json`)
- **Runtime:** `next@16.4.6`, `react@19.3.0`, `react-dom@19.3.0`, `@prisma/client@^6.19.3`, `zod@^4.6.7`
- **Tooling / Dev:** `prisma@^6.19.3`, `typescript@^5`, `tailwindcss@4.3.3`, `@tailwindcss/turbopack@4.3.3`, `eslint@^9`, `eslint-config-next@16.4.6`, `@types/node@^20`, `@types/react@^19`, `@types/react-dom@^19`

### Current Files
- **Configuration & Governance:**
  - `AGENTS.md` — Permanent product, $0 free-tier stack, and strict engineering rules (preserving Next.js agent rules block)
  - `PROJECT_STATUS.md` — This status and milestone document
  - `.env.example` — Placeholder-only environment template covering Neon PostgreSQL (`DATABASE_URL`, `DIRECT_URL`), Auth.js v5 + Google OAuth, Cloudflare R2, optional Adzuna keys, and logging/cron config
  - `prisma/schema.prisma` — Complete normalized 16-table PostgreSQL schema (`users`, `user_profiles`, `resumes`, `resume_versions`, `resume_skills`, `companies`, `job_sources`, `jobs`, `job_skills`, `job_snapshots`, `ingestion_runs`, `saved_jobs`, `applications`, `application_status_history`, `learning_roadmaps`, `learning_roadmap_items`)
  - `package.json`, `package-lock.json` — NPM manifest and lockfile (`dev`, `build`, `start`, `lint` scripts)
  - `tsconfig.json` — Strict TypeScript config with `@/*` mapped to `./src/*`
  - `next.config.ts` — Configured with `cacheComponents: true`, `partialPrefetching: true`, and `@tailwindcss/turbopack` CSS loader rule
  - `eslint.config.mjs` — ESLint 9 flat config with `eslint-config-next/core-web-vitals` and `eslint-config-next/typescript`
  - `.gitignore` — Excludes `node_modules`, `.next/`, `out/`, `build/`, `.env*` (except `!.env.example`), `.vercel`, and `next-env.d.ts`
  - `README.md` — Default Next.js starter README
- **Core Backend & Platform Utilities (`src/lib/`):**
  - `src/lib/env.ts` — Centralized Zod environment validation (`getEnv`, `getDatabaseEnv`, `getAuthEnv`, `getR2Env`, `getOptionalEnv`)
  - `src/lib/logger.ts` — Structured JSON logger with log-level filtering, error serialization, child bindings, and recursive secret redaction
  - `src/lib/errors.ts` — Typed `AppError` hierarchy, Zod/Prisma error normalization, consistent JSON `errorResponse`, and `withErrorHandler` wrapper
  - `src/lib/prisma.ts` — Lazy singleton `PrismaClient` helper (`getPrisma`) safe for dev HMR and build-time static analysis
- **Application & API Routes (`src/app/`):**
  - `src/app/api/health/route.ts` — Dynamic `GET /api/health` endpoint verifying PostgreSQL connectivity (`SELECT 1`) with latency reporting
  - `src/app/layout.tsx` — Root layout loading `Geist` and `Geist_Mono` Google fonts with default metadata
  - `src/app/globals.css` — Tailwind CSS v4 `@import "tailwindcss"` and theme variables
  - `src/app/page.tsx` — Default Next.js starter welcome page (preserved intact)
  - `src/app/favicon.ico` — Default starter favicon
- **Static Assets (`public/`):**
  - `file.svg`, `globe.svg`, `next.svg`, `vercel.svg`, `window.svg` (default starter SVGs)

---

## 2. Mock Data

- **None currently present.** No sample jobs, salary benchmarks, company lists, resumes, or seed fixtures exist in the codebase yet.
- Per `AGENTS.md`, future seed data (`prisma/seed.ts`) must remain strictly separate from Prisma migrations and must never fabricate live jobs, salaries, or match scores.

---

## 3. Missing Functionality

Domain features and remaining infrastructure to be built in Milestones 2–10:

1. **Additional UI & Storage Dependencies:** Recharts, TanStack Query, Auth.js v5 (`next-auth`), AWS S3 SDK for Cloudflare R2, and PDF/DOCX text extraction packages.
2. **Database Migrations & Seed Script (Neon + Prisma):** Initial Prisma migration generated against Neon PostgreSQL and separate `prisma/seed.ts` for reference companies/skills.
3. **Authentication & Ownership Guards:** Auth.js v5 with Google OAuth, session helpers, and server-side ownership enforcement (`session.user.id === resource.userId`) across all private API routes and Server Actions.
4. **Private Resume Storage (Cloudflare R2):** Presigned upload/download URL generation, file type/size validation, private bucket access, and deterministic resume text/skill parsing.
5. **ATS Job Discovery & Scheduled Ingestion:** Connectors for public ATS feeds (e.g., Greenhouse, Lever, Ashby) focused on India-first IT roles, deduplication, normalization, and a scheduled GitHub Actions ingestion workflow.
6. **India-First Market Intelligence:** Real aggregated analytics from ingested postings (role demand by city/hub such as Bengaluru, Hyderabad, Pune, NCR, Chennai; skill frequency trends; remote/hybrid split; verified salary bands where disclosed) visualized with Recharts.
7. **Deterministic Resume Matching:** Transparent, reproducible scoring algorithm comparing parsed resume skills, experience, and role keywords against ingested job requirements with explicit matched/missing skill breakdowns.
8. **Personalized Learning Roadmaps:** Skill-gap-driven roadmap generation tied to target roles and missing skills, with progress tracking per user.
9. **Application Tracker:** Private pipeline tracker (`SAVED`, `APPLIED`, `SCREENING`, `INTERVIEWING`, `OFFER`, `REJECTED`, `WITHDRAWN`) with status history, notes, resume version linkage, and follow-up dates.
10. **Production Readiness:** Error/loading boundaries, automated unit/integration tests for deterministic matching and ownership checks, CI checks (`lint`, `typecheck`, `build`), and Vercel Hobby deployment configuration.

---

## 4. Current Architecture

### Active Layout
```text
jobpulse/
├── AGENTS.md                 # Permanent engineering & product rules
├── PROJECT_STATUS.md         # Current status & 10-milestone roadmap
├── .env.example              # Placeholder-only env var template
├── prisma/
│   └── schema.prisma         # Normalized 16-table PostgreSQL schema
├── next.config.ts            # Next.js 16 + Turbopack + cacheComponents config
├── eslint.config.mjs         # ESLint 9 + Next.js core-web-vitals/TS rules
├── tsconfig.json             # Strict TS with @/* -> ./src/*
├── public/                   # Default starter SVG assets
└── src/
    ├── lib/
    │   ├── env.ts            # Centralized Zod env validation
    │   ├── errors.ts         # AppError hierarchy & API error handler
    │   ├── logger.ts         # Structured JSON logger with secret redaction
    │   └── prisma.ts         # Singleton PrismaClient accessor
    └── app/
        ├── api/health/route.ts # DB connectivity health check endpoint
        ├── globals.css       # Tailwind CSS v4 entry
        ├── layout.tsx        # Root App Router layout
        └── page.tsx          # Default Next.js starter page
```

### Target $0 Free-Tier Architecture
- **Client & SSR Layer:** Next.js App Router (Server Components + Route Handlers / Server Actions), Tailwind CSS, TanStack Query for client cache/mutations, Recharts for market intelligence charts.
- **Data & Auth Layer:** PostgreSQL on Neon accessed via Prisma ORM; Auth.js v5 (Google OAuth) managing user sessions.
- **Object Storage:** Cloudflare R2 private bucket accessed exclusively via short-lived presigned URLs after ownership verification.
- **Ingestion & Hosting:** GitHub Actions cron workflow triggering ATS ingestion jobs into Neon PostgreSQL; application hosted on Vercel Hobby.

---

## 5. Implementation Milestones (10-Milestone Plan)

| Milestone | Name | Scope & Deliverables | Status |
| :--- | :--- | :--- | :--- |
| **M1** | **Foundation & Governance** | Next.js App Router + TS + Tailwind scaffold, Git branch `feat/milestone-1-foundation`, `AGENTS.md`, `PROJECT_STATUS.md`, `.env.example`, 16-table Prisma schema, `env.ts`, `logger.ts`, `errors.ts`, `prisma.ts`, and `/api/health`. | **Completed** |
| **M2** | **Database Migrations & Reference Seed (Neon + Prisma)** | Run Prisma migrations (`init`, `ats_ingestion_schema`, `add_auth_tables`) against Neon PostgreSQL and keep `prisma/seed-sources.ts` strictly separate from migrations. | **Completed** |
| **M3** | **Authentication & Ownership Enforcement (Auth.js v5)** | Integrate Edge-safe Auth.js v5 (`next-auth@beta`) with Google OAuth + `@auth/prisma-adapter`, `src/middleware.ts` route protection, `requireSession`/`assertOwnership`/`sanitizeCallbackUrl`, `/signin`, navbar account menu, and `/api/profile` + `/profile`. | **Completed** |
| **M4** | **ATS Job Ingestion Pipeline & GitHub Actions** | Build public ATS connectors (Greenhouse, Lever, Ashby), India-first location/city/skill normalization, idempotent deduplication, conservative 2-run closure, `job_snapshots`, `/api/cron/ingest`, `.github/workflows/ingest-jobs.yml`, and live Neon DB ingestion across 14 verified boards. | **Completed** |
| **M5** | **Job Discovery UI & Company Intelligence** | Material Design 3 UI shell (`/`), URL-driven `/jobs` search & multi-filter discovery with facets/sorting/pagination, `/jobs/[id]` detail page, `/companies` & `/companies/[slug]` intelligence pages, and `/api/jobs`, `/api/jobs/[id]`, `/api/companies`, `/api/companies/[slug]`. | **Completed** |
| **M6** | **Private Resume Storage & Parsing (Cloudflare R2)** | Implement R2 presigned upload/download URLs with strict ownership checks, resume version persistence, and deterministic text/skill extraction. | Pending |
| **M7** | **Deterministic Resume Matching Engine** | Build transparent, reproducible scoring (`matchedSkills`, `missingSkills`, experience/title alignment, weighted breakdown) with zero fabricated scores and unit tests. | Pending |
| **M8** | **India-First Market Intelligence Dashboards** | Build `/insights` analytics views backed strictly by ingested ATS data (city hubs, top skills, role trends, disclosed compensation stats) using Recharts. | Pending |
| **M9** | **Learning Roadmaps & Application Tracker** | Build skill-gap learning roadmaps with milestone progress tracking and a private job application pipeline tracker with status history linked to saved jobs and resumes. | Pending |
| **M10** | **Hardening, Verification & Vercel Hobby Launch** | Add comprehensive tests, security/ownership audit, empty/error states, CI (`npm run lint` & `npm run build`), and production deployment on Vercel Hobby. | Pending |
