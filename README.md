<div align="center">
  <img src="./public/jobpulse-icon.png" alt="JobPulse Logo" width="80" height="80" />
  <h1>JobPulse</h1>
  <p><strong>India-First IT Job Market Intelligence & Career Tracking Platform</strong></p>
  <p>
    Built with Next.js App Router, TypeScript, Prisma, Neon PostgreSQL, Auth.js v5, and Material Design 3 — engineered to run live in production at <strong>$0/month</strong>.
  </p>

  <p>
    <a href="https://jobpulse-bay.vercel.app/"><strong>Live App</strong></a> ·
    <a href="https://jobpulse-bay.vercel.app/jobs">Browse Jobs</a> ·
    <a href="https://jobpulse-bay.vercel.app/companies">Companies</a> ·
    <a href="https://jobpulse-bay.vercel.app/privacy">Privacy Policy</a> ·
    <a href="https://jobpulse-bay.vercel.app/terms">Terms of Service</a>
  </p>
</div>

---

## Overview

**JobPulse** aggregates verified, live software engineering openings directly from public Applicant Tracking Systems (ATS) — eliminating stale reposts and recruiter spam — and pairs them with company intelligence, resume management, explainable job matching, skill-gap roadmaps, and application tracking tailored for the Indian IT market.

---

## Key Features

### 1. Verified Live ATS Job Aggregation
- **Direct ATS Integrations:** Pulls structured openings directly from **Greenhouse**, **Lever**, and **Ashby** public company boards with direct employer apply links.
- **Automated Sync & Hygiene:** Scheduled GitHub Actions pipelines handle data normalization, deduplication, and conservative closure detection so closed roles are retired automatically.

### 2. Fast Job Discovery & Multi-Facet Filtering
- **Precision Search:** Database-level keyword search paired with filters for Indian tech hubs, work mode (`Remote`, `Hybrid`, `Onsite`), experience level, company, and posting recency.
- **Material Design 3 Interface:** Clean, responsive Google-inspired UI with structured job detail pages, skill tags, and fast pagination.

### 3. Company Hiring Intelligence
- **Company Directory & Profiles:** Browse verified hiring companies with live open-role counts, location footprints, work-mode breakdowns, and direct links to official ATS career portals.

### 4. Private Resume Management
- **Encrypted Cloud Storage:** Upload PDF and DOCX resumes to a private Cloudflare R2 bucket with access strictly gated through short-lived presigned URLs.
- **Automated Parsing & Versioning:** Extracts clean text, canonical tech skills, detected roles, and estimated years of experience while supporting multiple named resume versions and a default profile resume.

### 5. Explainable Resume-to-Job Matching
- **Weighted Composite Scoring:** Evaluates required skills, preferred skills, experience alignment, role fit, and location preferences into a transparent `0–100%` match score.
- **Clear Skill Breakdowns:** Highlights matched, partial, and missing skills alongside optional AI-assisted contextual fit analysis.

### 6. Personalized Learning Roadmaps
- **Targeted Skill-Gap Plans:** Turns missing job requirements into prioritized learning steps with practical project recommendations, effort estimates, and progress tracking.

### 7. End-to-End Application Tracker
- **7-Stage Hiring Pipeline:** Track roles across `Saved`, `Applied`, `Screening`, `Interview`, `Offer`, `Rejected`, and `Withdrawn` stages.
- **Notes & Audit History:** Attach interview dates, follow-up reminders, and notes to each application with an immutable status-change timeline.

### 8. India IT Market Intelligence
- **Hiring Analytics Dashboard:** Visualizes role posting velocity, top in-demand engineering skills, city-wise demand distribution, work-mode splits, and disclosed compensation trends.

---

## Tech Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Framework** | Next.js (App Router) + TypeScript | Full-stack SSR/RSC web app & API routes |
| **Styling** | Tailwind CSS (Material Design 3) | Clean, accessible Google-inspired UI |
| **Database & ORM** | Neon PostgreSQL + Prisma ORM | Relational schema over pooled TLS connections |
| **Authentication** | Auth.js v5 (Google OAuth 2.0) | Secure sessions, middleware guards & ownership checks |
| **File Storage** | Cloudflare R2 | Private PDF/DOCX resume storage via short-lived signed URLs |
| **Automation** | GitHub Actions Cron | Scheduled ATS ingestion & database syncs |
| **Hosting** | Vercel Hobby | Edge routing & serverless deployment |
| **Testing** | Vitest + Playwright | Unit, API isolation, and end-to-end verification |

---

## Local Development Setup

### Prerequisites
- Node.js `20+` and `npm`
- A free [Neon PostgreSQL](https://neon.tech/) database
- Google OAuth 2.0 credentials (for sign-in features)
- Cloudflare R2 bucket & API token (for private resume uploads)

### 1. Clone & Install
```bash
git clone [https://github.com/sudeep-h/jobpulse.git](https://github.com/sudeep-h/jobpulse.git)
cd jobpulse
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your values:

```env
# Database (Neon PostgreSQL)
DATABASE_URL="postgresql://user:password@ep-xxx-pooler.region.aws.neon.tech/neondb?sslmode=require"
DIRECT_URL="postgresql://user:password@ep-xxx.region.aws.neon.tech/neondb?sslmode=require"

# Auth.js v5 & Google OAuth
AUTH_SECRET="generate-a-random-32-byte-secret"
AUTH_GOOGLE_ID="your-google-oauth-client-id"
AUTH_GOOGLE_SECRET="your-google-oauth-client-secret"

# Ingestion Cron Security
CRON_SECRET="generate-a-64-char-hex-secret"

# Cloudflare R2 (Private Resume Storage)
R2_ACCOUNT_ID="your-cloudflare-account-id"
R2_ACCESS_KEY_ID="your-r2-access-key-id"
R2_SECRET_ACCESS_KEY="your-r2-secret-access-key"
R2_BUCKET_NAME="jobpulse-resumes"
```

### 3. Run Database Migrations & Start Dev Server
```bash
npx prisma migrate dev
npx prisma generate
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start local Next.js development server |
| `npm run build` | Type-check and build production bundle |
| `npm run lint` | Run ESLint checks |
| `npm test` | Run Vitest unit & API test suite |
| `npm run ingest` | Trigger ATS job ingestion locally against the configured database |

---

## Security & Privacy

- **Minimal OAuth Scopes:** Google Sign-In only accesses basic profile information (name, email, and avatar).
- **Strict Ownership Isolation:** Every authenticated mutation and private resource endpoint enforces server-side session checks, ownership guards, and `Cache-Control: private, no-store` headers.
- **Private Storage:** User resumes are stored in a non-public Cloudflare R2 bucket and served exclusively via short-lived presigned URLs.

---

## Author

Built and maintained by **[Sudeep Hipparge](https://github.com/sudeep-h)**.
