import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { executeWorkflow } from '@/lib/engine/runner';
import { runEvents } from '@/lib/engine/events';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { workflow_id, input } = body;

    if (!workflow_id) {
      return NextResponse.json({ error: 'Missing workflow_id parameter' }, { status: 400 });
    }

    // 1. Fetch workflow and triggers
    const workflow = await prisma.workflow.findUnique({
      where: { id: workflow_id },
      include: {
        triggers: true,
        organization: true,
        steps: { orderBy: { position: 'asc' } }
      }
    });

    if (!workflow) {
      return NextResponse.json({ error: 'Workflow not found' }, { status: 404 });
    }

    // 2. Validate webhook trigger exists
    const webhookTrigger = workflow.triggers.find(t => t.type === 'webhook');
    if (!webhookTrigger) {
      return NextResponse.json({ error: 'This workflow does not have an active Webhook trigger configured.' }, { status: 403 });
    }

    // 3. Verify webhook secret
    const triggerConfig = JSON.parse(webhookTrigger.config);
    const configuredSecret = triggerConfig.secret || 'acme_webhook_secret_key_123';
    
    const requestSecret = req.headers.get('X-Webhook-Secret') || new URL(req.url).searchParams.get('secret');

    if (requestSecret !== configuredSecret) {
      return NextResponse.json({ error: 'Unauthorized: Invalid X-Webhook-Secret header or secret query parameter' }, { status: 401 });
    }

    // 4. Verify Organization Quota
    if (workflow.organization.quotaUsed >= workflow.organization.quotaLimit) {
      return NextResponse.json({ error: 'Quota exceeded: Your organization has reached its execution limit.' }, { status: 403 });
    }

    // 5. Initialize Workflow Run
    const run = await prisma.workflowRun.create({
      data: {
        workflowId: workflow.id,
        status: 'running',
        startedAt: new Date(),
        createdBy: 'user-webhook-trigger',
      }
    });

    // Create the input-carrying step run for the first step
    if (workflow.steps.length > 0) {
      await prisma.stepRun.create({
        data: {
          workflowRunId: run.id,
          workflowStepId: workflow.steps[0].id,
          status: 'pending',
          input: JSON.stringify(input || {}),
        }
      });
    }

    // Start running asynchronously in the background
    executeWorkflow(run.id);

    return NextResponse.json({
      message: 'Workflow successfully triggered',
      run_id: run.id,
      status: run.status,
      started_at: run.startedAt?.toISOString()
    });
  } catch (error: any) {
    console.error('Webhook execution trigger failed:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
