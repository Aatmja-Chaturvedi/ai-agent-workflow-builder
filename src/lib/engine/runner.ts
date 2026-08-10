import { prisma } from '@/lib/db';
import { runEvents } from './events';

// Helper to resolve input templates like {{input.message}} or {{steps.Sentiment Analysis.output}}
function resolveTemplate(template: string, runInput: any, stepRuns: any[]): string {
  if (!template) return '';
  let resolved = template;

  // 1. Resolve run input parameters e.g. {{input.message}}
  if (runInput && typeof runInput === 'object') {
    for (const [key, value] of Object.entries(runInput)) {
      resolved = resolved.replace(new RegExp(`{{\\s*input\\.${key}\\s*}}`, 'g'), String(value));
    }
  }

  // 2. Resolve previous step outputs e.g. {{steps.Sentiment Analysis.output}}
  for (const sr of stepRuns) {
    const stepName = sr.workflowStep.name;
    const outputVal = sr.output ? JSON.parse(sr.output) : '';
    const outputStr = typeof outputVal === 'object' ? JSON.stringify(outputVal) : String(outputVal);
    
    resolved = resolved.replace(new RegExp(`{{\\s*steps\\.${stepName}\\.output\\s*}}`, 'g'), outputStr);
    resolved = resolved.replace(new RegExp(`{{\\s*steps\\.${stepName}\\s*}}`, 'g'), outputStr);
    // Support without curly braces too if referenced directly
    if (resolved === stepName) {
      resolved = outputStr;
    }
  }

  return resolved;
}

// Simulated LLM Call (Gemini API production integration with stub fallback)
async function callLLM(prompt: string, config: any): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY || process.env.LLM_API_KEY;
  const model = config.model || 'gemini-2.5-flash';
  
  if (apiKey) {
    try {
      console.log(`Calling real Gemini LLM API (${model})...`);
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: parseFloat(config.temperature || '0.2'),
          }
        }),
      });

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Gemini API error: ${res.status} - ${errText}`);
      }

      const data = await res.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) throw new Error('Empty response from Gemini API');
      
      return text.trim();
    } catch (err: any) {
      console.error('LLM API Call failed:', err);
      throw err;
    }
  } else {
    // Stub fallback with artificial delay
    console.log('Gemini API key not found. Using simulation stub...');
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    // Simulate smart parsing: check if feedback contains positive words
    const promptLower = prompt.toLowerCase();
    if (promptLower.includes('great') || promptLower.includes('love') || promptLower.includes('good') || promptLower.includes('positive') || promptLower.includes('happy')) {
      return 'POSITIVE';
    }
    return 'NEGATIVE';
  }
}

// HTTP request execution
async function callHTTP(method: string, url: string, headersStr: string, bodyStr: string): Promise<any> {
  const headers = headersStr ? JSON.parse(headersStr) : {};
  const options: RequestInit = {
    method: method || 'GET',
    headers,
  };

  if (method !== 'GET' && bodyStr) {
    options.body = bodyStr;
  }

  const res = await fetch(url, options);
  
  if (!res.ok) {
    throw new Error(`HTTP Request failed with status ${res.status}`);
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return await res.json();
  }
  return await res.text();
}

// Main execution function
export async function executeWorkflow(runId: string) {
  try {
    const run = await prisma.workflowRun.findUnique({
      where: { id: runId },
      include: {
        workflow: {
          include: {
            steps: { orderBy: { position: 'asc' } }
          }
        }
      }
    });

    if (!run) return;

    // Load all current step runs to access completed outputs
    let stepRuns = await prisma.stepRun.findMany({
      where: { workflowRunId: runId },
      include: { workflowStep: true },
      orderBy: { workflowStep: { position: 'asc' } }
    });

    const runInput = run.error ? null : (stepRuns[0]?.input ? JSON.parse(stepRuns[0].input) : {});

    // Loop through steps sequentially
    for (const step of run.workflow.steps) {
      // Find or create step run
      let stepRun = stepRuns.find(sr => sr.workflowStepId === step.id);
      
      if (!stepRun) {
        stepRun = await prisma.stepRun.create({
          data: {
            workflowRunId: runId,
            workflowStepId: step.id,
            status: 'pending',
          },
          include: { workflowStep: true }
        });
        stepRuns.push(stepRun);
      }

      // Skip completed or skipped steps
      if (stepRun.status === 'completed' || stepRun.status === 'skipped' || stepRun.status === 'approved') {
        continue;
      }

      // If execution was paused (at an approval gate) and this is that gate, we resume it
      if (stepRun.status === 'paused') {
        // If it was paused, and now we are resuming, we don't execute yet, we check if it is approved.
        // Wait, if it is paused, we break. The approval mutation updates status to 'approved' and calls resumeWorkflowRun.
        break;
      }

      // Mark running
      await prisma.stepRun.update({
        where: { id: stepRun.id },
        data: {
          status: 'running',
          startedAt: new Date(),
        }
      });
      runEvents.emitUpdate(runId);

      // Parse step configuration
      const stepConfig = JSON.parse(step.config);
      let stepOutput: any = null;
      let stepError: string | null = null;
      let attemptCount = 0;

      // Executing step based on type
      while (attemptCount < 2) { // Allow up to 1 retry (max 2 attempts)
        attemptCount++;
        try {
          if (step.type === 'llm_call') {
            const prompt = resolveTemplate(stepConfig.prompt, runInput, stepRuns);
            stepOutput = await callLLM(prompt, stepConfig);
          } 
          else if (step.type === 'http_request') {
            const resolvedUrl = resolveTemplate(stepConfig.url, runInput, stepRuns);
            const resolvedBody = resolveTemplate(stepConfig.body, runInput, stepRuns);
            stepOutput = await callHTTP(stepConfig.method, resolvedUrl, stepConfig.headers, resolvedBody);
          } 
          else if (step.type === 'conditional_branch') {
            // Evaluates conditional branch
            const fieldValue = resolveTemplate(stepConfig.field, runInput, stepRuns);
            const targetValue = stepConfig.value;
            const op = stepConfig.operator || 'contains';

            let matched = false;
            const valStr = String(fieldValue).toLowerCase();
            const targetStr = String(targetValue).toLowerCase();

            if (op === 'equals') {
              matched = valStr === targetStr;
            } else if (op === 'contains') {
              matched = valStr.includes(targetStr);
            } else if (op === 'not_equals') {
              matched = valStr !== targetStr;
            }

            stepOutput = { matched };

            // If it evaluates to false, we skip subsequent steps until position 4 (DB Write)
            if (!matched) {
              console.log(`Conditional evaluated to FALSE, skipping subsequent steps until position 4.`);
              // Mark next steps as skipped until position 4
              const stepsToSkip = run.workflow.steps.filter(
                s => s.position > step.position && s.position < 4
              );
              for (const sToSkip of stepsToSkip) {
                await prisma.stepRun.upsert({
                  where: {
                    id: stepRuns.find(sr => sr.workflowStepId === sToSkip.id)?.id || 'dummy-non-existent-id'
                  },
                  create: {
                    workflowRunId: runId,
                    workflowStepId: sToSkip.id,
                    status: 'skipped',
                    completedAt: new Date(),
                  },
                  update: {
                    status: 'skipped',
                    completedAt: new Date(),
                  }
                });
              }
            }
          } 
          else if (step.type === 'approval_gate') {
            // Pause execution
            await prisma.stepRun.update({
              where: { id: stepRun.id },
              data: {
                status: 'paused',
                startedAt: new Date(),
              }
            });
            await prisma.workflowRun.update({
              where: { id: runId },
              data: { status: 'paused' }
            });
            runEvents.emitUpdate(runId);
            return; // Exit sequence loop (paused)
          } 
          else if (step.type === 'db_write') {
            const key = stepConfig.key || 'output';
            const value = resolveTemplate(stepConfig.value, runInput, stepRuns);
            
            // Write to DbWriteLogs table
            await prisma.dbWriteLog.create({
              data: {
                workflowRunId: runId,
                stepRunId: stepRun.id,
                key,
                value,
              }
            });

            stepOutput = { success: true, key, value };
          } 
          else if (step.type === 'notify') {
            const message = resolveTemplate(stepConfig.message || 'Workflow finished', runInput, stepRuns);
            console.log(`[NOTIFICATION ACTION]: ${message}`);
            stepOutput = { success: true, message };
          }

          // If execution succeeded, break retry loop
          stepError = null;
          break;
        } catch (err: any) {
          stepError = err.message || 'Step execution failed';
          console.error(`Attempt ${attemptCount} failed for step "${step.name}":`, stepError);
          // Wait 1s before retry
          if (attemptCount < 2) {
            await new Promise(resolve => setTimeout(resolve, 1000));
          }
        }
      }

      // Update step run state after attempt loop
      if (stepError) {
        // Step failed after retries
        await prisma.stepRun.update({
          where: { id: stepRun.id },
          data: {
            status: 'failed',
            attemptCount,
            error: stepError,
            completedAt: new Date(),
          }
        });
        await prisma.workflowRun.update({
          where: { id: runId },
          data: {
            status: 'failed',
            error: `Step "${step.name}" failed: ${stepError}`,
            completedAt: new Date(),
          }
        });
        runEvents.emitUpdate(runId);
        return; // Terminate execution
      } else {
        // Step completed successfully
        await prisma.stepRun.update({
          where: { id: stepRun.id },
          data: {
            status: 'completed',
            attemptCount,
            output: JSON.stringify(stepOutput),
            completedAt: new Date(),
          }
        });
        // Update local memory list of stepRuns so downstream templates can resolve this step output
        stepRun.status = 'completed';
        stepRun.output = JSON.stringify(stepOutput);
        runEvents.emitUpdate(runId);
      }
    }

    // 4. If reached here, workflow finished successfully
    const completedRun = await prisma.workflowRun.update({
      where: { id: runId },
      data: {
        status: 'completed',
        completedAt: new Date(),
      }
    });

    // Increment organization usage on successful completion
    await prisma.organization.update({
      where: { id: run.workflow.orgId },
      data: {
        quotaUsed: { increment: 1 }
      }
    });

    runEvents.emitUpdate(runId);
  } catch (error: any) {
    console.error('Workflow execution engine error:', error);
    await prisma.workflowRun.update({
      where: { id: runId },
      data: {
        status: 'failed',
        error: error.message || 'Internal execution error',
        completedAt: new Date(),
      }
    });
    runEvents.emitUpdate(runId);
  }
}

// Action Trigger Workflow Run (invoked asynchronously in backend)
export async function triggerWorkflowRun(workflowId: string, userId: string) {
  // 1. Create run record
  const run = await prisma.workflowRun.create({
    data: {
      workflowId,
      status: 'running',
      startedAt: new Date(),
      createdBy: userId,
    }
  });

  // Start execution in the background asynchronously
  executeWorkflow(run.id);

  return run;
}

// Action Resume Workflow Run (invoked after approval)
export async function resumeWorkflowRun(runId: string, userId: string) {
  // Update run status to running
  await prisma.workflowRun.update({
    where: { id: runId },
    data: {
      status: 'running',
    }
  });

  runEvents.emitUpdate(runId);

  // Resume execution asynchronously
  executeWorkflow(runId);
}
