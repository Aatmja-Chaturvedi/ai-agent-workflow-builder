# AI Agent Workflow Builder

A production-quality full-stack AI Agent Workflow Builder built with Next.js, TypeScript, Tailwind CSS, and a self-contained local backend that simulates Nhost authentication and the Hasura GraphQL Engine with SQLite.

This project is structured as a technical hiring assignment, demonstrating clean architecture, security boundaries, step sequencer design, human-in-the-loop validation, and real-time observability.

---

## 🚀 Features

- **Auth Simulator**: Full Nhost authentication mimicry with multi-organization support, cookies-based sessions, and an **Identity Switcher** widget for easy role-switching during testing.
- **Workflow Builder**: Interactive builder supporting step creation, step configuration, reordering, deleting, and step-level security enforcement.
- **Sequential Step sequencer**: Executes workflows in order.
  - **LLM Call**: Connects to Gemini API with automatic simulation fallback.
  - **HTTP Request**: Real external REST API caller.
  - **Conditional Branch**: Evaluates outputs (contains, equals) and forks different paths by skipping ahead.
  - **Approval Gate**: Pauses sequencer and awaits human validation.
  - **DB Write**: Inserts logs into database (restricted to Owners).
  - **Notify**: Emits messages (restricted to Owners).
- **Human-In-The-Loop**: Pauses sequencer on approval step and resumes instantly once approved by Owner or Editor.
- **Real-Time Observability**: Streams step runs states live using **Server-Sent Events (SSE)** subscription to ensure a zero-polling reactive UI.
- **Step-level Security**: Evaluates role level checks. Viewer is read-only, Editor cannot configure/write/notify/webhook trigger, Owner has full access.
- **Usage Quota**: Halts executions when quota limit is reached.
- **Webhooks**: Accepts incoming POST requests, verifies webhook signature/secret, and triggers workflow runs in the background.

---

## 🛠 Tech Stack

- **Frontend**: Next.js App Router, React, TypeScript, Tailwind CSS, Lucide Icons, Fetch GraphQL Client.
- **Database**: SQLite (via Prisma Client) for local self-contained running.
- **Backend / APIs**: Next.js API Routes.
  - GraphQL engine endpoint (`/api/graphql`)
  - Session endpoint (`/api/auth/*`)
  - Webhook endpoint (`/api/webhook/trigger`)
  - Real-time SSE subscription endpoint (`/api/runs/subscription`)

---

## 📁 Database Schema

Prisma models mapped to SQLite (fully identical fields to Hasura PG schema DDL):

- **organizations**: `id`, `name`, `quota_limit`, `quota_used`, `created_at`, `updated_at`.
- **org_members**: `id`, `org_id`, `user_id`, `role` (owner/editor/viewer), `created_at`.
- **workflows**: `id`, `org_id`, `name`, `description`, `created_by`, `created_at`, `updated_at`.
- **workflow_steps**: `id`, `workflow_id`, `name`, `type`, `position`, `config` (JSON string), `created_at`, `updated_at`.
- **workflow_triggers**: `id`, `workflow_id`, `type`, `config`, `created_at`.
- **workflow_runs**: `id`, `workflow_id`, `status` (pending/running/paused/completed/failed), `started_at`, `completed_at`, `created_by`, `error`, `created_at`.
- **step_runs**: `id`, `workflow_run_id`, `workflow_step_id`, `status`, `input`, `output`, `error`, `attempt_count`, `approved_by`, `approved_at`, `started_at`, `completed_at`, `created_at`.
- **db_write_logs**: `id`, `workflow_run_id`, `step_run_id`, `key`, `value`, `created_at`.

---

## 🛡 Security & Permission Model

Security is enforced at two distinct layers:

### Layer 1: Row-Level Security (Hasura Permission Style)
- For every query or mutation, the API identifies the calling `user_id` from cookies/headers and checks their organization membership (`org_members`).
- A user belonging to Organization A can never query, edit, delete, or trigger any workflow belonging to Organization B, even if they manually guess its UUID. All resolvers automatically execute membership validations.

### Layer 2: Step-Level & Role-Level Access
- **Owner**: Full workspace privileges. Can invite members, edit/delete workflows, add restricted steps (`db_write`, `notify`, webhook triggers), trigger manually, and approve paused gates.
- **Editor**: Can create/edit workflows, reorder normal steps, trigger runs, and approve paused gates. Cannot manage members, and cannot add or edit `db_write`, `notify`, or webhook triggers.
- **Viewer**: Read-only. Cannot create/edit/delete/trigger/approve any workflow. The UI hides interactive buttons, and the backend GraphQL endpoints explicitly throw 403 errors if any mutation is attempted.

---

## ⚙ Local Setup

### 1. Extract and Install
```bash
# Navigate to the workspace folder
cd ai-agent-workflow-builder

# Install dependencies (Node v20+ recommended)
npm install
```

### 2. Configure Database & Seed Data
SQLite requires zero local service installation.
```bash
# Push Prisma schema and create SQLite database
npx prisma db push

# Seed the database with Acme AI (Org A) and Beta AI (Org B) teams
node prisma/seed.js
```

### 3. Set Environment Variables
Create a `.env` file in the root folder with the following contents:
```env
# Optional LLM Key. If unset, the engine runs in simulated stub mode
GEMINI_API_KEY=your_gemini_api_key_here
```

### 4. Run the Dev Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 🪝 Webhook Usage

Workflows with Webhook triggers can be executed by making a POST request:

```bash
curl -X POST http://localhost:3000/api/webhook/trigger \
  -H "Content-Type: application/json" \
  -H "X-Webhook-Secret: acme_webhook_secret_key_123" \
  -d '{
    "workflow_id": "wf-customer-intelligence",
    "input": {
      "message": "This is great customer feedback, I love this agent tool!"
    }
  }'
```

---

## 🔗 Deployment

This application is ready for Vercel deployment:
1. Push this folder to a GitHub repository.
2. Link the repository to your Vercel account.
3. Configure the environment variables (e.g. `GEMINI_API_KEY`).
4. Since SQLite is serverless and ephemeral on Vercel, database logs will reset on serverless function restarts. For a production persistence database, you should swap the Prisma datasource provider to `postgresql` and link a Supabase/Neon PostgreSQL database.

---

## ⚠️ Known Limitations

1. **SQLite Storage**: In serverless deployments (Vercel), SQLite's database is read-only or ephemeral, meaning runs history resets on function spin-downs. Switch to PostgreSQL for persistent deployments.
2. **In-Memory SSE Events**: In multi-instance or serverless environments, SSE events are limited to the current Node process. Swap `EventEmitter` to a Redis PubSub cluster or PostgreSQL `LISTEN/NOTIFY` for production scaling.
