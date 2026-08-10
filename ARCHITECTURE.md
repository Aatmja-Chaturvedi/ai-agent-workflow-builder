# Architecture Design Document

This document explains the technical rationale behind the design and implementation of the AI Agent Workflow Builder.

---

## 1. Database Schema Structure
The schema is designed to represent a multi-tenant workflow builder with execution history tracking.
- **organizations** acts as the top-level tenant container.
- **org_members** resolves multi-tenancy memberships and handles role assignments (`owner`, `editor`, `viewer`).
- **workflows** contains metadata about the agent canvas.
- **workflow_steps** are decoupled from workflows. Decoupling allows easy reordering via a simple `position` index (integer), preventing complex linked-list traversals.
- **workflow_triggers** are decoupled so that a single workflow can have multiple execution methods (e.g. trigger manually, call webhook, or trigger via db event).
- **workflow_runs** tracks overall execution runs and states.
- **step_runs** stores individual step runs, recording inputs, outputs, errors, and approved credentials, which ensures auditability.

---

## 2. Rationale for JSONB Step Configuration
Workflow step configurations are highly dynamic. An `llm_call` step needs a prompt and temperature, whereas an `http_request` step requires URL, method, headers, and body parameters.
Storing step configuration as a `JSONB` column:
- Avoids sparse columns or excessive join tables for each step type.
- Allows the UI to easily send arbitrary JSON configurations.
- Makes the system extensible: developers can add new step types (e.g. `slack_message`, `vector_search`) without modifying the database schema or running migrations.

---

## 3. Organization Isolation & Hasura Permissions
Security must never be trusted to the frontend.
- **GraphQL Context**: For every request entering `/api/graphql` or `/api/runs/subscription`, we resolve the calling user's ID.
- **Row-Level Security**: Every query and mutation first queries `org_members` to ensure that the user has an active membership matching the target organization. If the organization ID does not match, a `403 Forbidden` or `Access Denied` error is returned, preventing malicious actors from querying other organizations' workflows by guessing UUIDs.

---

## 4. Action Authorization
Hasura Actions represent custom business logic endpoints (e.g. `triggerWorkflowRun`, `approveStep`).
The backend validates authorization before executing the action:
- **Role Permission enforcement**: Resolves user role. If role is `viewer`, mutations are rejected.
- **Restricted step enforcement**: If role is `editor` and they attempt to add or configure restricted steps like `db_write` or `notify` or webhook triggers, the backend throws a validation error, preventing unauthorized write access to application boundaries.

---

## 5. Approval Gates: Pausing and Resuming
- **Pausing**: When the sequencer reaches an `approval_gate` step, it updates the `step_run` status to `paused` and the `workflow_run` status to `paused`. The sequencer loop breaks immediately, saving all states and releasing the execution thread.
- **Resuming**: When an authorized owner/editor calls the `approveStep(step_run_id)` Action:
  1. The backend verifies the user's role is `owner` or `editor`.
  2. The step status is updated to `approved`, recording `approved_by` and `approved_at`.
  3. The runner loads the workflow state, resumes the sequencer loop starting from the step immediately following the approval gate, and runs it to completion.

---

## 6. Transient Failure Retries
Transient network lags or rate limits are common in LLM and HTTP calls.
- The sequencer wraps step executions in a retry block.
- If a step fails, the `attempt_count` is incremented. The system waits for 1 second, and executes the step once more.
- If the retry also fails, the step is marked as `failed`, the overall workflow status is updated to `failed`, and execution terminates.

---

## 7. Quota Enforcement
Organization quotas prevent cost runs and resource exhaustion.
- Before starting any run, the sequencer checks if `quota_used >= quota_limit`. If so, execution is aborted, and a GraphQL error is thrown.
- Quotas are only incremented upon *successful* completion of a workflow run, which ensures organizations are only billed/charged for functional executions.

---

## 8. Real-time Subscription via SSE
GraphQL subscriptions are simulated using Server-Sent Events (SSE).
- Next.js API route `/api/runs/subscription?runId=XYZ` opens a persistent HTTP connection (`Connection: keep-alive`).
- In-memory `runEvents` (an `EventEmitter` singleton) registers a listener for the run ID.
- When the background sequencer executes steps, it calls `runEvents.emitUpdate(runId)`.
- The listener queries the database for the current step runs state and immediately pushes it to the client. This ensures zero client-side polling and instant UI updates.
