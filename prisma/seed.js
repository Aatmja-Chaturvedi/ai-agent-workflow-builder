const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('Seeding database...');

  // Clean existing database tables
  await prisma.dbWriteLog.deleteMany({});
  await prisma.stepRun.deleteMany({});
  await prisma.workflowRun.deleteMany({});
  await prisma.workflowTrigger.deleteMany({});
  await prisma.workflowStep.deleteMany({});
  await prisma.workflow.deleteMany({});
  await prisma.orgMember.deleteMany({});
  await prisma.organization.deleteMany({});

  // 1. Create Organizations
  const orgA = await prisma.organization.create({
    data: {
      id: 'org-acme-ai',
      name: 'Acme AI',
      quotaLimit: 100,
      quotaUsed: 72,
    }
  });

  const orgB = await prisma.organization.create({
    data: {
      id: 'org-beta-ai',
      name: 'Beta AI',
      quotaLimit: 100,
      quotaUsed: 0,
    }
  });

  // 2. Create Members
  // Org A: Owner (Aatmja Chaturvedi), Editor (Rahul Sharma), Viewer (Priya Mehta)
  await prisma.orgMember.create({
    data: {
      id: 'member-owner-a',
      orgId: orgA.id,
      userId: 'user-owner-a-id',
      role: 'owner',
    }
  });

  await prisma.orgMember.create({
    data: {
      id: 'member-editor-a',
      orgId: orgA.id,
      userId: 'user-editor-a-id',
      role: 'editor',
    }
  });

  await prisma.orgMember.create({
    data: {
      id: 'member-viewer-a',
      orgId: orgA.id,
      userId: 'user-viewer-a-id',
      role: 'viewer',
    }
  });

  // Org B: Owner (Beta Owner), Viewer (Beta Viewer)
  await prisma.orgMember.create({
    data: {
      id: 'member-owner-b',
      orgId: orgB.id,
      userId: 'user-owner-b-id',
      role: 'owner',
    }
  });

  await prisma.orgMember.create({
    data: {
      id: 'member-viewer-b',
      orgId: orgB.id,
      userId: 'user-viewer-b-id',
      role: 'viewer',
    }
  });

  // 3. Create Workflows for Org A
  const workflowA = await prisma.workflow.create({
    data: {
      id: 'wf-customer-intelligence',
      orgId: orgA.id,
      name: 'Customer Intelligence Workflow',
      description: 'Analyze user feedback, enrich with mock data, check sentiment, and write to database with human-in-the-loop validation.',
      createdBy: 'user-owner-a-id',
    }
  });

  // 4. Create steps for Workflow A
  const stepsConfig = [
    {
      id: 'step-llm-call',
      name: 'Sentiment Analysis',
      type: 'llm_call',
      position: 0,
      config: JSON.stringify({
        model: 'gemini-2.5-flash',
        prompt: 'Analyze the sentiment of this feedback. Answer in one word: POSITIVE or NEGATIVE.\nFeedback: {{input.message}}',
        temperature: 0.2
      })
    },
    {
      id: 'step-http-request',
      name: 'Fetch Enrichment',
      type: 'http_request',
      position: 1,
      config: JSON.stringify({
        method: 'GET',
        url: 'https://jsonplaceholder.typicode.com/posts/1',
        headers: JSON.stringify({ 'Content-Type': 'application/json' }),
        body: ''
      })
    },
    {
      id: 'step-conditional',
      name: 'Route on Sentiment',
      type: 'conditional_branch',
      position: 2,
      config: JSON.stringify({
        field: 'Sentiment Analysis', // Reference step name
        operator: 'contains',
        value: 'POSITIVE'
      })
    },
    {
      id: 'step-approval',
      name: 'Manager Approval',
      type: 'approval_gate',
      position: 3,
      config: JSON.stringify({})
    },
    {
      id: 'step-db-write',
      name: 'Log to Database',
      type: 'db_write',
      position: 4,
      config: JSON.stringify({
        key: 'positive_feedback_log',
        value: 'Sentiment Analysis' // Reference step name to write its output
      })
    }
  ];

  for (const step of stepsConfig) {
    await prisma.workflowStep.create({
      data: {
        id: step.id,
        workflowId: workflowA.id,
        name: step.name,
        type: step.type,
        position: step.position,
        config: step.config
      }
    });
  }

  // 5. Create triggers for Workflow A
  await prisma.workflowTrigger.create({
    data: {
      id: 'trigger-manual',
      workflowId: workflowA.id,
      type: 'manual',
      config: '{}'
    }
  });

  await prisma.workflowTrigger.create({
    data: {
      id: 'trigger-webhook',
      workflowId: workflowA.id,
      type: 'webhook',
      config: JSON.stringify({
        secret: 'acme_webhook_secret_key_123'
      })
    }
  });

  // 6. Create a dummy workflow for Org B to test isolation
  const workflowB = await prisma.workflow.create({
    data: {
      id: 'wf-beta-internal',
      orgId: orgB.id,
      name: 'Beta Internal Automated Analytics',
      description: 'Beta AI internal automated workflow.',
      createdBy: 'user-owner-b-id',
    }
  });

  await prisma.workflowStep.create({
    data: {
      id: 'step-beta-llm',
      workflowId: workflowB.id,
      name: 'Generate Draft Response',
      type: 'llm_call',
      position: 0,
      config: JSON.stringify({
        model: 'gemini-2.5-flash',
        prompt: 'Generate an automatic draft support response.',
        temperature: 0.7
      })
    }
  });

  await prisma.workflowTrigger.create({
    data: {
      id: 'trigger-beta-manual',
      workflowId: workflowB.id,
      type: 'manual',
      config: '{}'
    }
  });

  console.log('Database successfully seeded!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
