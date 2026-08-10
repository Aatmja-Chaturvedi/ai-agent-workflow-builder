import { NextRequest, NextResponse } from 'next/server';
import { graphql, buildSchema } from 'graphql';
import { prisma } from '@/lib/db';
import { triggerWorkflowRun } from '@/lib/engine/runner';

// 1. GraphQL Type Definitions (Schema)
const schema = buildSchema(`
  type Organization {
    id: String!
    name: String!
    quotaLimit: Int!
    quotaUsed: Int!
    createdAt: String!
    updatedAt: String!
  }

  type OrgMember {
    id: String!
    orgId: String!
    userId: String!
    role: String!
    createdAt: String!
    name: String!
    email: String!
  }

  type Workflow {
    id: String!
    orgId: String!
    name: String!
    description: String
    createdBy: String!
    createdAt: String!
    updatedAt: String!
    steps: [WorkflowStep!]!
    triggers: [WorkflowTrigger!]!
    runs: [WorkflowRun!]!
    latestRun: WorkflowRun
  }

  type WorkflowStep {
    id: String!
    workflowId: String!
    name: String!
    type: String!
    position: Int!
    config: String!
    createdAt: String!
    updatedAt: String!
  }

  type WorkflowTrigger {
    id: String!
    workflowId: String!
    type: String!
    config: String!
    createdAt: String!
  }

  type WorkflowRun {
    id: String!
    workflowId: String!
    status: String!
    startedAt: String
    completedAt: String
    createdBy: String!
    error: String
    createdAt: String!
    stepRuns: [StepRun!]!
  }

  type StepRun {
    id: String!
    workflowRunId: String!
    workflowStepId: String!
    status: String!
    input: String
    output: String
    error: String
    attemptCount: Int!
    approvedBy: String
    approvedAt: String
    startedAt: String
    completedAt: String
    createdAt: String!
    step: WorkflowStep
  }

  type Query {
    organizations: [Organization!]!
    organizationMembers(orgId: String!): [OrgMember!]!
    workflows(orgId: String!): [Workflow!]!
    workflow(id: String!): Workflow
    workflowRuns(workflowId: String!): [WorkflowRun!]!
    workflowRun(id: String!): WorkflowRun
    usageStats(orgId: String!): UsageStats!
  }

  type UsageStats {
    totalRuns: Int!
    successfulRuns: Int!
    failedRuns: Int!
    averageDuration: Float!
    quotaLimit: Int!
    quotaUsed: Int!
  }

  type Mutation {
    createWorkflow(orgId: String!, name: String!, description: String): Workflow!
    updateWorkflow(id: String!, name: String!, description: String): Workflow!
    deleteWorkflow(id: String!): Boolean!
    
    createWorkflowStep(workflowId: String!, name: String!, type: String!, position: Int!, config: String!): WorkflowStep!
    updateWorkflowStep(id: String!, name: String!, config: String!): WorkflowStep!
    deleteWorkflowStep(id: String!): Boolean!
    reorderWorkflowSteps(workflowId: String!, stepIds: [String!]!): [WorkflowStep!]!

    createWorkflowTrigger(workflowId: String!, type: String!, config: String!): WorkflowTrigger!
    deleteWorkflowTrigger(id: String!): Boolean!

    triggerWorkflowRun(workflowId: String!): WorkflowRun!
    approveStep(stepRunId: String!): StepRun!
  }
`);

// Helper to check user membership and role in an organization
async function authenticateUser(userId: string, orgId: string) {
  const member = await prisma.orgMember.findFirst({
    where: { orgId, userId },
    include: { organization: true },
  });

  if (!member) {
    throw new Error('Access denied: You are not a member of this organization.');
  }

  return member; // returns membership (role, etc.)
}

// Helper to get workflow and verify org access
async function getWorkflowWithAccess(workflowId: string, userId: string) {
  const workflow = await prisma.workflow.findUnique({
    where: { id: workflowId },
  });

  if (!workflow) {
    throw new Error('Workflow not found');
  }

  // Verify access
  await authenticateUser(userId, workflow.orgId);

  return workflow;
}

// 2. GraphQL Resolvers
const rootValue = {
  // --- Queries ---
  organizations: async (_args: any, context: any) => {
    const memberships = await prisma.orgMember.findMany({
      where: { userId: context.userId },
      include: { organization: true },
    });
    return memberships.map(m => m.organization);
  },

  organizationMembers: async ({ orgId }: { orgId: string }, context: any) => {
    await authenticateUser(context.userId, orgId);

    const members = await prisma.orgMember.findMany({
      where: { orgId },
      orderBy: { createdAt: 'asc' },
    });

    const emailMap: Record<string, string> = {
      'user-owner-a-id': 'owner-a@acme.ai',
      'user-editor-a-id': 'editor-a@acme.ai',
      'user-viewer-a-id': 'viewer-a@acme.ai',
      'user-owner-b-id': 'owner-b@beta.ai',
      'user-viewer-b-id': 'viewer-b@beta.ai',
    };

    return members.map(m => {
      const email = emailMap[m.userId] || `${m.userId.replace('user-', '')}@custom.ai`;
      const name = email.split('@')[0].split('-').map((s: string) => s.charAt(0).toUpperCase() + s.slice(1)).join(' ');
      return {
        ...m,
        createdAt: m.createdAt.toISOString(),
        name,
        email,
      };
    });
  },

  workflows: async ({ orgId }: { orgId: string }, context: any) => {
    await authenticateUser(context.userId, orgId);

    const workflows = await prisma.workflow.findMany({
      where: { orgId },
      include: {
        steps: { orderBy: { position: 'asc' } },
        triggers: true,
        runs: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        }
      },
      orderBy: { updatedAt: 'desc' },
    });

    return workflows.map(w => ({
      ...w,
      createdAt: w.createdAt.toISOString(),
      updatedAt: w.updatedAt.toISOString(),
      latestRun: w.runs[0] ? {
        ...w.runs[0],
        startedAt: w.runs[0].startedAt?.toISOString(),
        completedAt: w.runs[0].completedAt?.toISOString(),
        createdAt: w.runs[0].createdAt.toISOString(),
      } : null,
    }));
  },

  workflow: async ({ id }: { id: string }, context: any) => {
    const workflow = await prisma.workflow.findUnique({
      where: { id },
      include: {
        steps: { orderBy: { position: 'asc' } },
        triggers: true,
        runs: {
          orderBy: { createdAt: 'desc' },
        }
      }
    });

    if (!workflow) return null;

    // Row-level Security
    await authenticateUser(context.userId, workflow.orgId);

    return {
      ...workflow,
      createdAt: workflow.createdAt.toISOString(),
      updatedAt: workflow.updatedAt.toISOString(),
      steps: workflow.steps.map(s => ({
        ...s,
        createdAt: s.createdAt.toISOString(),
        updatedAt: s.updatedAt.toISOString(),
      })),
      latestRun: workflow.runs[0] ? {
        ...workflow.runs[0],
        startedAt: workflow.runs[0].startedAt?.toISOString(),
        completedAt: workflow.runs[0].completedAt?.toISOString(),
        createdAt: workflow.runs[0].createdAt.toISOString(),
      } : null,
    };
  },

  workflowRuns: async ({ workflowId }: { workflowId: string }, context: any) => {
    await getWorkflowWithAccess(workflowId, context.userId);

    const runs = await prisma.workflowRun.findMany({
      where: { workflowId },
      orderBy: { createdAt: 'desc' },
    });

    return runs.map(r => ({
      ...r,
      startedAt: r.startedAt?.toISOString(),
      completedAt: r.completedAt?.toISOString(),
      createdAt: r.createdAt.toISOString(),
    }));
  },

  workflowRun: async ({ id }: { id: string }, context: any) => {
    const run = await prisma.workflowRun.findUnique({
      where: { id },
      include: {
        workflow: true,
        stepRuns: {
          include: { workflowStep: true },
          orderBy: { createdAt: 'asc' },
        }
      }
    });

    if (!run) return null;

    // Row-level Security
    await authenticateUser(context.userId, run.workflow.orgId);

    return {
      ...run,
      startedAt: run.startedAt?.toISOString(),
      completedAt: run.completedAt?.toISOString(),
      createdAt: run.createdAt.toISOString(),
      stepRuns: run.stepRuns.map(sr => ({
        ...sr,
        startedAt: sr.startedAt?.toISOString(),
        completedAt: sr.completedAt?.toISOString(),
        approvedAt: sr.approvedAt?.toISOString(),
        createdAt: sr.createdAt.toISOString(),
        step: {
          ...sr.workflowStep,
          createdAt: sr.workflowStep.createdAt.toISOString(),
          updatedAt: sr.workflowStep.updatedAt.toISOString(),
        }
      })),
    };
  },

  usageStats: async ({ orgId }: { orgId: string }, context: any) => {
    const membership = await authenticateUser(context.userId, orgId);

    // Compute stats
    const workflows = await prisma.workflow.findMany({
      where: { orgId },
      select: { id: true },
    });
    const workflowIds = workflows.map(w => w.id);

    const totalRuns = await prisma.workflowRun.count({
      where: { workflowId: { in: workflowIds } },
    });

    const successfulRuns = await prisma.workflowRun.count({
      where: { workflowId: { in: workflowIds }, status: 'completed' },
    });

    const failedRuns = await prisma.workflowRun.count({
      where: { workflowId: { in: workflowIds }, status: 'failed' },
    });

    const runs = await prisma.workflowRun.findMany({
      where: {
        workflowId: { in: workflowIds },
        status: 'completed',
        startedAt: { not: null },
        completedAt: { not: null },
      },
      select: { startedAt: true, completedAt: true },
    });

    let averageDuration = 0;
    if (runs.length > 0) {
      const totalDuration = runs.reduce((sum, run) => {
        const diff = run.completedAt!.getTime() - run.startedAt!.getTime();
        return sum + diff;
      }, 0);
      averageDuration = (totalDuration / runs.length) / 1000; // in seconds
    }

    return {
      totalRuns,
      successfulRuns,
      failedRuns,
      averageDuration,
      quotaLimit: membership.organization.quotaLimit,
      quotaUsed: membership.organization.quotaUsed,
    };
  },

  // --- Mutations ---
  createWorkflow: async ({ orgId, name, description }: { orgId: string, name: string, description?: string }, context: any) => {
    const membership = await authenticateUser(context.userId, orgId);

    // Authorization check
    if (membership.role === 'viewer') {
      throw new Error('Unauthorized: Viewers cannot create workflows.');
    }

    const workflow = await prisma.workflow.create({
      data: {
        orgId,
        name,
        description,
        createdBy: context.userId,
      }
    });

    return {
      ...workflow,
      createdAt: workflow.createdAt.toISOString(),
      updatedAt: workflow.updatedAt.toISOString(),
      steps: [],
      triggers: [],
      runs: [],
    };
  },

  updateWorkflow: async ({ id, name, description }: { id: string, name: string, description?: string }, context: any) => {
    const workflow = await prisma.workflow.findUnique({ where: { id } });
    if (!workflow) throw new Error('Workflow not found');

    const membership = await authenticateUser(context.userId, workflow.orgId);
    if (membership.role === 'viewer') {
      throw new Error('Unauthorized: Viewers cannot edit workflows.');
    }

    const updated = await prisma.workflow.update({
      where: { id },
      data: { name, description },
    });

    return {
      ...updated,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  },

  deleteWorkflow: async ({ id }: { id: string }, context: any) => {
    const workflow = await prisma.workflow.findUnique({ where: { id } });
    if (!workflow) throw new Error('Workflow not found');

    const membership = await authenticateUser(context.userId, workflow.orgId);
    if (membership.role !== 'owner') {
      throw new Error('Unauthorized: Only Owners can delete workflows.');
    }

    await prisma.workflow.delete({ where: { id } });
    return true;
  },

  createWorkflowStep: async (
    { workflowId, name, type, position, config }: { workflowId: string, name: string, type: string, position: number, config: string },
    context: any
  ) => {
    const workflow = await prisma.workflow.findUnique({ where: { id: workflowId } });
    if (!workflow) throw new Error('Workflow not found');

    const membership = await authenticateUser(context.userId, workflow.orgId);
    
    // Authorization check: role based and step-level checks
    if (membership.role === 'viewer') {
      throw new Error('Unauthorized: Viewers cannot add steps.');
    }

    if (membership.role === 'editor') {
      if (type === 'db_write' || type === 'notify') {
        throw new Error(`Unauthorized: Editors cannot configure "${type}" steps.`);
      }
    }

    // Validation: Check correct type
    const allowedTypes = ['llm_call', 'http_request', 'db_write', 'notify', 'conditional_branch', 'approval_gate'];
    if (!allowedTypes.includes(type)) {
      throw new Error('Invalid step type');
    }

    const step = await prisma.workflowStep.create({
      data: {
        workflowId,
        name,
        type,
        position,
        config,
      }
    });

    return {
      ...step,
      createdAt: step.createdAt.toISOString(),
      updatedAt: step.updatedAt.toISOString(),
    };
  },

  updateWorkflowStep: async ({ id, name, config }: { id: string, name: string, config: string }, context: any) => {
    const step = await prisma.workflowStep.findUnique({
      where: { id },
      include: { workflow: true }
    });
    if (!step) throw new Error('Step not found');

    const membership = await authenticateUser(context.userId, step.workflow.orgId);
    if (membership.role === 'viewer') {
      throw new Error('Unauthorized: Viewers cannot edit steps.');
    }

    // Step-level Security: Editor can't modify config to contain restricted steps
    if (membership.role === 'editor') {
      if (step.type === 'db_write' || step.type === 'notify') {
        throw new Error(`Unauthorized: Editors cannot modify "${step.type}" step configuration.`);
      }
    }

    const updated = await prisma.workflowStep.update({
      where: { id },
      data: { name, config },
    });

    return {
      ...updated,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  },

  deleteWorkflowStep: async ({ id }: { id: string }, context: any) => {
    const step = await prisma.workflowStep.findUnique({
      where: { id },
      include: { workflow: true }
    });
    if (!step) throw new Error('Step not found');

    const membership = await authenticateUser(context.userId, step.workflow.orgId);
    if (membership.role === 'viewer') {
      throw new Error('Unauthorized: Viewers cannot delete steps.');
    }

    if (membership.role === 'editor') {
      if (step.type === 'db_write' || step.type === 'notify') {
        throw new Error(`Unauthorized: Editors cannot delete "${step.type}" steps.`);
      }
    }

    await prisma.workflowStep.delete({ where: { id } });

    // Shift other positions
    const remaining = await prisma.workflowStep.findMany({
      where: { workflowId: step.workflowId },
      orderBy: { position: 'asc' },
    });

    for (let i = 0; i < remaining.length; i++) {
      await prisma.workflowStep.update({
        where: { id: remaining[i].id },
        data: { position: i },
      });
    }

    return true;
  },

  reorderWorkflowSteps: async ({ workflowId, stepIds }: { workflowId: string, stepIds: string[] }, context: any) => {
    const workflow = await prisma.workflow.findUnique({ where: { id: workflowId } });
    if (!workflow) throw new Error('Workflow not found');

    const membership = await authenticateUser(context.userId, workflow.orgId);
    if (membership.role === 'viewer') {
      throw new Error('Unauthorized: Viewers cannot reorder steps.');
    }

    // Save positions in transaction
    await prisma.$transaction(
      stepIds.map((id, index) =>
        prisma.workflowStep.update({
          where: { id },
          data: { position: index },
        })
      )
    );

    const steps = await prisma.workflowStep.findMany({
      where: { workflowId },
      orderBy: { position: 'asc' },
    });

    return steps.map(s => ({
      ...s,
      createdAt: s.createdAt.toISOString(),
      updatedAt: s.updatedAt.toISOString(),
    }));
  },

  createWorkflowTrigger: async ({ workflowId, type, config }: { workflowId: string, type: string, config: string }, context: any) => {
    const workflow = await prisma.workflow.findUnique({ where: { id: workflowId } });
    if (!workflow) throw new Error('Workflow not found');

    const membership = await authenticateUser(context.userId, workflow.orgId);
    if (membership.role === 'viewer') {
      throw new Error('Unauthorized: Viewers cannot add triggers.');
    }

    if (membership.role === 'editor' && type === 'webhook') {
      throw new Error('Unauthorized: Editors cannot configure webhook triggers.');
    }

    const trigger = await prisma.workflowTrigger.create({
      data: {
        workflowId,
        type,
        config,
      }
    });

    return {
      ...trigger,
      createdAt: trigger.createdAt.toISOString(),
    };
  },

  deleteWorkflowTrigger: async ({ id }: { id: string }, context: any) => {
    const trigger = await prisma.workflowTrigger.findUnique({
      where: { id },
      include: { workflow: true }
    });
    if (!trigger) throw new Error('Trigger not found');

    const membership = await authenticateUser(context.userId, trigger.workflow.orgId);
    if (membership.role === 'viewer') {
      throw new Error('Unauthorized: Viewers cannot delete triggers.');
    }

    if (membership.role === 'editor' && trigger.type === 'webhook') {
      throw new Error('Unauthorized: Editors cannot delete webhook triggers.');
    }

    await prisma.workflowTrigger.delete({ where: { id } });
    return true;
  },

  // --- Hasura Actions ---
  triggerWorkflowRun: async ({ workflowId }: { workflowId: string }, context: any) => {
    const workflow = await prisma.workflow.findUnique({
      where: { id: workflowId },
      include: { organization: true }
    });
    if (!workflow) throw new Error('Workflow not found');

    const membership = await authenticateUser(context.userId, workflow.orgId);

    // Verify Role
    if (membership.role === 'viewer') {
      throw new Error('Unauthorized: Viewers cannot execute workflows.');
    }

    // Verify Quota
    if (workflow.organization.quotaUsed >= workflow.organization.quotaLimit) {
      throw new Error('Unable to start workflow: Your organization has reached its execution quota.');
    }

    // Trigger run asynchronously in engine runner
    const run = await triggerWorkflowRun(workflowId, context.userId);

    return {
      ...run,
      startedAt: run.startedAt?.toISOString(),
      completedAt: run.completedAt?.toISOString(),
      createdAt: run.createdAt.toISOString(),
      stepRuns: [],
    };
  },

  approveStep: async ({ stepRunId }: { stepRunId: string }, context: any) => {
    const stepRun = await prisma.stepRun.findUnique({
      where: { id: stepRunId },
      include: {
        workflowRun: {
          include: { workflow: true }
        }
      }
    });

    if (!stepRun) throw new Error('Step run not found');

    const workflow = stepRun.workflowRun.workflow;
    const membership = await authenticateUser(context.userId, workflow.orgId);

    // Verify User Role is Owner or Editor
    if (membership.role === 'viewer') {
      throw new Error('Approval required: You do not have permission to approve this step.');
    }

    if (stepRun.status !== 'paused' || stepRun.workflowRun.status !== 'paused') {
      throw new Error('Step is not currently paused for approval.');
    }

    // Mark step as approved and trigger resumption in background
    const updatedStepRun = await prisma.stepRun.update({
      where: { id: stepRunId },
      data: {
        status: 'approved',
        approvedBy: context.userId,
        approvedAt: new Date(),
      }
    });

    // Resume workflow execution in engine runner asynchronously
    // Import dynamically to avoid circular dependencies
    const { resumeWorkflowRun } = require('@/lib/engine/runner');
    resumeWorkflowRun(stepRun.workflowRunId, context.userId);

    return {
      ...updatedStepRun,
      startedAt: updatedStepRun.startedAt?.toISOString(),
      completedAt: updatedStepRun.completedAt?.toISOString(),
      approvedAt: updatedStepRun.approvedAt?.toISOString(),
      createdAt: updatedStepRun.createdAt.toISOString(),
    };
  }
};

// POST Handler for GraphQL Queries and Mutations
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { query, variables } = body;

    // Get Auth Context from custom headers or session cookies
    const userIdCookie = req.cookies.get('user_id')?.value;
    const userIdHeader = req.headers.get('X-Hasura-User-Id');
    const userId = userIdHeader || userIdCookie;

    if (!userId) {
      return NextResponse.json({
        errors: [{ message: 'Authentication required. Please sign in.' }]
      }, { status: 401 });
    }

    const context = { userId };

    const result = await graphql({
      schema,
      source: query,
      variableValues: variables,
      rootValue,
      contextValue: context,
    });

    // Check for schema validation errors or execution errors
    if (result.errors) {
      console.error('GraphQL Execution Errors:', result.errors);
      return NextResponse.json({
        errors: result.errors.map(e => ({ message: e.message }))
      }, { status: 400 });
    }

    return NextResponse.json(result);
  } catch (error: any) {
    console.error('GraphQL HTTP handler error:', error);
    return NextResponse.json({
      errors: [{ message: error.message || 'Internal Server Error' }]
    }, { status: 500 });
  }
}
