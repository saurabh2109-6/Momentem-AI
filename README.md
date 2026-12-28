# Momentum × StudyMate AI

A unified production monorepo combining **Momentum** (AI-assisted daily planner, habit tracker, consistency analytics, and E2EE friend chat) with **StudyMate AI** (competitive exam preparation platform powered by the official `@google/genai` SDK and Socket.IO real-time 1v1 multiplayer quiz battles).

---

## Architecture Overview

- **Frontend (`frontend/`)**: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Framer Motion, Lucide React, `socket.io-client`, Axios with transparent JWT refresh rotation.
- **Backend (`backend/`)**: NestJS 11 REST API + `@nestjs/websockets` (`/battles` Socket.IO namespace), Prisma ORM (`@prisma/client`), Argon2 password & OTP hashing, Google Gemini API via `@google/genai`, and automatic local JSON database fallback (`backend/.db/*.json`) when local/cloud PostgreSQL is unavailable.
- **Database (`backend/prisma/`)**: Relational schema covering daily planning (`User`, `Profile`, `Goal`, `Habit`, `Friendship`, `ChatRoom`, `Session`, `AuditLog`) and StudyMate AI (`Exam`, `Subject`, `Topic`, `Quiz`, `Question`, `QuizAttempt`, `UserAnswer`, `Challenge`, `Battle`, `BattleParticipant`, `BattleAnswer`, `Achievement`, `UserAchievement`, `UserStatistics`).

---

## Environment Configuration

Copy `.env.example` values into `backend/.env` and `frontend/.env.local`:

| Variable | Side | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Backend | PostgreSQL / Neon connection string used by Prisma ORM. |
| `GEMINI_API_KEY` | Backend only | Google AI Studio API key used exclusively server-side by `@google/genai`. Never expose to the browser. |
| `GEMINI_MODEL` | Backend only | Active Gemini model identifier (recommended: `gemini-3.5-flash-lite`). |
| `AUTH_SECRET` / `JWT_SECRET` | Backend | Signing key for JWT access tokens and Socket.IO handshake verification. |
| `JWT_REFRESH_SECRET` | Backend | Signing key for rotating refresh tokens (30-day session when Remember Me is enabled). |
| `NEXT_PUBLIC_APP_URL` | Frontend/Backend | Canonical frontend URL (default: `http://localhost:3000`). |
| `NEXT_PUBLIC_API_URL` | Frontend | Backend REST base URL (default: `http://localhost:3001/api`). |
| `SOCKET_SERVER_URL` / `NEXT_PUBLIC_SOCKET_URL` | Frontend | Socket.IO server origin (default: `http://localhost:3001`). |

---

## Setup & Local Development

1. **Install dependencies** (from repository root):
   ```bash
   npm install
   ```

2. **Generate Prisma client**:
   ```bash
   npm run db:generate
   ```

3. **Run database migrations & seed exams/achievements** (when PostgreSQL is running):
   ```bash
   npx prisma migrate deploy --schema backend/prisma/schema.prisma
   npm run db:seed
   ```
   > If local PostgreSQL is offline, `PrismaService` automatically falls back to `backend/.db/*.json` and `StudyCatalogService` seeds competitive exams (UPSC CSE, SSC CGL/CHSL, GATE CSE, JEE, NEET, CUET, Banking, State PCS, University Semester Exams) and achievements on startup.

4. **Start development servers**:
   ```bash
   npm run dev:backend   # http://localhost:3001/api + Socket.IO /battles
   npm run dev:frontend  # http://localhost:3000
   ```

5. **Run tests & type checks**:
   ```bash
   npm run test:backend
   ./node_modules/.bin/tsc -p backend/tsconfig.json --noEmit
   ./node_modules/.bin/tsc -p frontend/tsconfig.json --noEmit
   ```

---

## Implemented Routes

- `/` — Landing page showcasing Momentum Planner & StudyMate AI
- `/auth`, `/login`, `/signup`, `/forgot-password` — Registration (OTP email verification + confirm password), Login (`Remember me`), Forgot/Reset password
- `/dashboard` — Daily Planner Overview, Calendar Planner (read-only Past History, today/future scheduling), Encrypted Chat, Friend Hub, Consistency Analytics, AI Assistant
- `/studymate` — Student Study Hub (daily progress, weekly chart, challenges, recent battles, 6 main quick actions)
- `/studymate/exams` & `/studymate/topics` — Competitive & University Semester Exam selector + Custom exam/subject/topic builder
- `/studymate/solo` & `/studymate/solo/[attemptId]` — Gemini-powered Solo Study Quiz (MCQ, Multi-Select, True/False, Numerical, Progressive Difficulty Mode, negative marking toggle, server grading, explanations & weak-topic drilldown)
- `/friends` — User search by username/email/friend code, requests, live online presence, permitted public stats
- `/studymate/challenges` — Real-time friend battle challenge invitations
- `/studymate/battles/[id]` & `/studymate/battles/[id]/results` — Synchronized 1v1 Socket.IO Battle Arena & Results
- `/leaderboard` — Global, Friends, Weekly, Monthly leaderboards & Achievement badges
- `/studymate/ai` — Study with AI Tutor (Explain, Simplify, Practice, Short Notes, Wrong-Answer Breakdown, Examples, 7-Day Revision Plan)
- `/profile` & `/settings` — Profile editor, target exams/subjects, study stats, quiz defaults & password security

---

## Production Deployment

1. Provision a PostgreSQL instance (e.g. Neon, Railway, or RDS) and configure `DATABASE_URL`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `AUTH_SECRET`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, and `FRONTEND_URL` on the backend host.
2. Run `npx prisma migrate deploy --schema backend/prisma/schema.prisma` and `npm run db:seed` during backend release, then `npm run build:backend` and `npm run start:prod --workspace=backend`.
3. Deploy `frontend/` (e.g. Vercel) with `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_API_URL`, and `NEXT_PUBLIC_SOCKET_URL` pointing to your backend service (ensuring WebSocket/sticky-session support for Socket.IO `/battles`).
