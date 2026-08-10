import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { runEvents } from '@/lib/engine/events';

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const runId = url.searchParams.get('runId');

  // 1. Auth check
  const userIdCookie = req.cookies.get('user_id')?.value;
  const userIdHeader = req.headers.get('X-Hasura-User-Id');
  const userId = userIdHeader || userIdCookie;

  if (!userId) {
    return new Response('Unauthorized: Please sign in.', { status: 401 });
  }

  if (!runId) {
    return new Response('Missing runId parameter.', { status: 400 });
  }

  try {
    // 2. Security Check: Row-level isolation
    const run = await prisma.workflowRun.findUnique({
      where: { id: runId },
      include: {
        workflow: {
          select: { orgId: true }
        }
      }
    });

    if (!run) {
      return new Response('Run not found.', { status: 404 });
    }

    // Verify user belongs to workflow's organization
    const member = await prisma.orgMember.findFirst({
      where: {
        orgId: run.workflow.orgId,
        userId: userId,
      }
    });

    if (!member) {
      return new Response('Access Denied: You do not have access to this run history.', { status: 403 });
    }

    // 3. Establish SSE Connection
    const responseStream = new TransformStream();
    const writer = responseStream.writable.getWriter();
    const encoder = new TextEncoder();

    // Helper to fetch and write step runs
    const sendUpdates = async () => {
      try {
        const stepRuns = await prisma.stepRun.findMany({
          where: { workflowRunId: runId },
          include: { workflowStep: true },
          orderBy: { workflowStep: { position: 'asc' } },
        });

        const formatted = stepRuns.map(sr => ({
          id: sr.id,
          status: sr.status,
          input: sr.input ? JSON.parse(sr.input) : null,
          output: sr.output ? JSON.parse(sr.output) : null,
          error: sr.error,
          attempt_count: sr.attemptCount,
          approved_by: sr.approvedBy,
          approved_at: sr.approvedAt?.toISOString() || null,
          started_at: sr.startedAt?.toISOString() || null,
          completed_at: sr.completedAt?.toISOString() || null,
          step: {
            name: sr.workflowStep.name,
            type: sr.workflowStep.type,
            position: sr.workflowStep.position,
          }
        }));

        const runState = await prisma.workflowRun.findUnique({
          where: { id: runId },
          select: { status: true, error: true, completedAt: true }
        });

        const payload = {
          runStatus: runState?.status || 'pending',
          error: runState?.error || null,
          completedAt: runState?.completedAt?.toISOString() || null,
          step_runs: formatted
        };

        await writer.write(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      } catch (err) {
        console.error('Error sending SSE updates:', err);
      }
    };

    // Send initial state immediately
    sendUpdates();

    // Setup update listener
    const onRunUpdated = () => {
      sendUpdates();
    };

    runEvents.onUpdate(runId, onRunUpdated);

    // Keepalive ping interval to prevent request timeout (every 15s)
    const pingInterval = setInterval(async () => {
      try {
        await writer.write(encoder.encode(': ping\n\n'));
      } catch (err) {
        // stream closed
      }
    }, 15000);

    // Clean up on close
    req.signal.addEventListener('abort', () => {
      runEvents.offUpdate(runId, onRunUpdated);
      clearInterval(pingInterval);
      writer.close();
    });

    return new Response(responseStream.readable, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
      },
    });
  } catch (error: any) {
    console.error('SSE connection error:', error);
    return new Response('Internal Server Error', { status: 500 });
  }
}
