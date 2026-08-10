'use client';

import React, { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { DashboardLayout } from '@/components/layout/dashboard-layout';
import { fetchGraphQL } from '@/lib/graphql-client';
import {
  ArrowLeft,
  Play,
  Save,
  Plus,
  Trash2,
  ChevronUp,
  ChevronDown,
  Sparkles,
  Globe,
  Database,
  Bell,
  Split,
  UserCheck,
  Loader2,
  AlertCircle,
  HelpCircle,
  Code,
  CheckCircle2,
  XCircle,
  Pause,
  Key,
  Copy,
  Check,
  X
} from 'lucide-react';
import Link from 'next/link';

interface Step {
  id: string;
  name: string;
  type: string;
  position: number;
  config: string;
}

interface Trigger {
  id: string;
  type: string;
  config: string;
}

interface WorkflowData {
  id: string;
  name: string;
  description: string;
  steps: Step[];
  triggers: Trigger[];
}

const getStatusBadge = (status: string) => {
  const styles: Record<string, string> = {
    completed: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
    failed: 'bg-red-500/10 text-red-400 border-red-500/20',
    running: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
    paused: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
    approved: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
    skipped: 'bg-zinc-800 text-zinc-500 border-zinc-700/20',
    pending: 'bg-zinc-500/10 text-zinc-400 border-zinc-500/20',
  };
  return (
    <span className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold border ${styles[status] || styles.pending}`}>
      {status}
    </span>
  );
};

function WorkflowBuilderCanvas({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const runId = searchParams.get('runId');
  const resolvedParams = React.use(params);
  const workflowId = resolvedParams.id;

  const { user, organization, role } = useAuth();
  
  // Builder state
  const [workflow, setWorkflow] = useState<WorkflowData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [showAddStepModal, setShowAddStepModal] = useState(false);
  const [canvasError, setCanvasError] = useState<string | null>(null);

  // Trigger states
  const [triggering, setTriggering] = useState(false);
  const [copied, setCopied] = useState(false);

  // Monitor State (Live Execution)
  const [runStatus, setRunStatus] = useState<string>('pending');
  const [runError, setRunError] = useState<string | null>(null);
  const [stepRuns, setStepRuns] = useState<any[]>([]);
  const [selectedStepRunId, setSelectedStepRunId] = useState<string | null>(null);
  const [approvingId, setApprovingId] = useState<string | null>(null);

  // Load workflow structure
  const loadWorkflow = async () => {
    if (!user?.id) return;
    try {
      const query = `
        query GetWorkflow($id: String!) {
          workflow(id: $id) {
            id
            name
            description
            steps {
              id
              name
              type
              position
              config
            }
            triggers {
              id
              type
              config
            }
          }
        }
      `;
      const res = await fetchGraphQL(query, { id: workflowId }, user?.id);
      if (res && res.__error) {
        setCanvasError(res.__error);
      } else if (res && res.workflow) {
        setWorkflow(res.workflow);
      } else {
        setCanvasError('Workflow not found or access denied.');
      }
    } catch (err: any) {
      setCanvasError(err.message || 'Failed to load workflow');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWorkflow();
  }, [workflowId, user?.id]);

  // Live SSE Stream Subscription for run monitoring
  useEffect(() => {
    if (!runId) return;

    console.log(`Subscribing to live updates for run ${runId}...`);
    // Connect to SSE stream
    const eventSource = new EventSource(`/api/runs/subscription?runId=${runId}`);

    eventSource.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        setRunStatus(payload.runStatus);
        setRunError(payload.error);
        setStepRuns(payload.step_runs);
      } catch (err) {
        console.error('Failed to parse SSE payload:', err);
      }
    };

    eventSource.onerror = (err) => {
      console.error('SSE connection error:', err);
      eventSource.close();
    };

    return () => {
      console.log(`Closing live connection for run ${runId}`);
      eventSource.close();
    };
  }, [runId]);

  // Handle Manual execution trigger
  const handleTriggerRun = async () => {
    if (role === 'viewer') return;
    setTriggering(true);
    try {
      const mutation = `
        mutation RunWorkflow($workflowId: String!) {
          triggerWorkflowRun(workflowId: $workflowId) {
            id
            status
          }
        }
      `;
      const res = await fetchGraphQL(mutation, { workflowId }, user?.id);
      const newRunId = res.triggerWorkflowRun.id;
      router.push(`/workflows/${workflowId}?runId=${newRunId}`);
    } catch (err: any) {
      alert(err.message || 'Failed to start execution');
    } finally {
      setTriggering(false);
    }
  };

  // Handle Step Approval
  const handleApproveStep = async (stepRunId: string) => {
    if (role === 'viewer') return;
    setApprovingId(stepRunId);
    try {
      const mutation = `
        mutation Approve($stepRunId: String!) {
          approveStep(stepRunId: $stepRunId) {
            id
            status
          }
        }
      `;
      await fetchGraphQL(mutation, { stepRunId }, user?.id);
      // Let subscription update UI
    } catch (err: any) {
      alert(err.message || 'Failed to approve step');
    } finally {
      setApprovingId(null);
    }
  };

  // Reorder steps
  const moveStep = async (index: number, direction: 'up' | 'down') => {
    if (!workflow || role === 'viewer') return;
    const steps = [...workflow.steps];
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= steps.length) return;

    // Swap steps
    const temp = steps[index];
    steps[index] = steps[targetIndex];
    steps[targetIndex] = temp;

    // Reassign positions
    const updatedSteps = steps.map((s, i) => ({ ...s, position: i }));
    setWorkflow({ ...workflow, steps: updatedSteps });

    // Instantly save to database
    try {
      const mutation = `
        mutation Reorder($workflowId: String!, $stepIds: [String!]!) {
          reorderWorkflowSteps(workflowId: $workflowId, stepIds: $stepIds) {
            id
            position
          }
        }
      `;
      await fetchGraphQL(mutation, {
        workflowId,
        stepIds: updatedSteps.map(s => s.id)
      }, user?.id);
    } catch (err: any) {
      alert(err.message || 'Failed to save reorder position');
      loadWorkflow(); // reload on fail
    }
  };

  // Add Step
  const addStep = async (type: string) => {
    if (!workflow || role === 'viewer') return;
    
    // Editor role validation
    if (role === 'editor' && (type === 'db_write' || type === 'notify')) {
      alert(`Unauthorized: Editors cannot add "${type}" steps.`);
      return;
    }

    const position = workflow.steps.length;
    let name = 'New Step';
    let config = '{}';

    // Set default configs
    if (type === 'llm_call') {
      name = 'AI Prompt';
      config = JSON.stringify({
        model: 'gemini-2.5-flash',
        prompt: 'Provide a summary of the feedback: {{input.message}}',
        temperature: 0.3
      });
    } else if (type === 'http_request') {
      name = 'Call External API';
      config = JSON.stringify({
        method: 'GET',
        url: 'https://jsonplaceholder.typicode.com/posts/1',
        headers: '{}',
        body: ''
      });
    } else if (type === 'conditional_branch') {
      name = 'Branch Logic';
      config = JSON.stringify({
        field: '',
        operator: 'contains',
        value: ''
      });
    } else if (type === 'approval_gate') {
      name = 'Await Approval';
      config = JSON.stringify({});
    } else if (type === 'db_write') {
      name = 'Write Database Log';
      config = JSON.stringify({
        key: 'output_key',
        value: ''
      });
    } else if (type === 'notify') {
      name = 'Send Notice';
      config = JSON.stringify({
        message: 'Workflow succeeded'
      });
    }

    try {
      const mutation = `
        mutation AddStep($workflowId: String!, $name: String!, $type: String!, $position: Int!, $config: String!) {
          createWorkflowStep(workflowId: $workflowId, name: $name, type: $type, position: $position, config: $config) {
            id
            name
            type
            position
            config
          }
        }
      `;
      const res = await fetchGraphQL(mutation, {
        workflowId,
        name,
        type,
        position,
        config
      }, user?.id);

      const newStep = res.createWorkflowStep;
      setWorkflow({
        ...workflow,
        steps: [...workflow.steps, newStep]
      });
      setSelectedStepId(newStep.id);
      setShowAddStepModal(false);
    } catch (err: any) {
      alert(err.message || 'Failed to add step');
    }
  };

  // Delete step
  const deleteStep = async (stepId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!workflow || role === 'viewer') return;

    const stepToDelete = workflow.steps.find(s => s.id === stepId);
    if (role === 'editor' && stepToDelete && (stepToDelete.type === 'db_write' || stepToDelete.type === 'notify')) {
      alert(`Unauthorized: Editors cannot delete restricted "${stepToDelete.type}" steps.`);
      return;
    }

    if (!confirm('Are you sure you want to delete this step?')) return;

    try {
      const mutation = `
        mutation DeleteStep($id: String!) {
          deleteWorkflowStep(id: $id)
        }
      `;
      await fetchGraphQL(mutation, { id: stepId }, user?.id);
      
      const updatedSteps = workflow.steps
        .filter(s => s.id !== stepId)
        .map((s, idx) => ({ ...s, position: idx }));

      setWorkflow({ ...workflow, steps: updatedSteps });
      if (selectedStepId === stepId) setSelectedStepId(null);
    } catch (err: any) {
      alert(err.message || 'Failed to delete step');
    }
  };

  // Save specific step changes
  const saveStepConfig = async (stepId: string, updatedName: string, updatedConfig: any) => {
    if (!workflow || role === 'viewer') return;
    setSaving(true);
    try {
      const mutation = `
        mutation UpdateStep($id: String!, $name: String!, $config: String!) {
          updateWorkflowStep(id: $id, name: $name, config: $config) {
            id
            name
            config
          }
        }
      `;
      await fetchGraphQL(mutation, {
        id: stepId,
        name: updatedName,
        config: JSON.stringify(updatedConfig)
      }, user?.id);

      const updatedSteps = workflow.steps.map(s => {
        if (s.id === stepId) {
          return { ...s, name: updatedName, config: JSON.stringify(updatedConfig) };
        }
        return s;
      });

      setWorkflow({ ...workflow, steps: updatedSteps });
    } catch (err: any) {
      alert(err.message || 'Failed to save configuration');
    } finally {
      setSaving(false);
    }
  };

  const getStepIcon = (type: string) => {
    const icons: Record<string, any> = {
      llm_call: <Sparkles className="w-4 h-4 text-indigo-400" />,
      http_request: <Globe className="w-4 h-4 text-cyan-400" />,
      db_write: <Database className="w-4 h-4 text-emerald-400" />,
      notify: <Bell className="w-4 h-4 text-pink-400" />,
      conditional_branch: <Split className="w-4 h-4 text-amber-400" />,
      approval_gate: <UserCheck className="w-4 h-4 text-purple-400" />,
    };
    return icons[type] || <HelpCircle className="w-4 h-4 text-zinc-400" />;
  };

  const getStepLabel = (type: string) => {
    const labels: Record<string, string> = {
      llm_call: 'LLM Call',
      http_request: 'HTTP Request',
      db_write: 'DB Write',
      notify: 'Notify',
      conditional_branch: 'Conditional Branch',
      approval_gate: 'Approval Gate',
    };
    return labels[type] || type;
  };

  const copyWebhookUrl = (webhookTrigger: Trigger) => {
    const config = JSON.parse(webhookTrigger.config);
    const secret = config.secret || 'acme_webhook_secret_key_123';
    const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
    const url = `${baseUrl}/api/webhook/trigger?secret=${secret}`;
    
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (loading) {
    return (
      <DashboardLayout>
        <div className="flex flex-col items-center justify-center h-[60vh] text-zinc-500">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-500 mb-4" />
          <p className="text-xs font-semibold uppercase tracking-wider">Loading workflow canvas...</p>
        </div>
      </DashboardLayout>
    );
  }

  if (canvasError || !workflow) {
    return (
      <DashboardLayout>
        <div className="max-w-md mx-auto mt-20 p-6 bg-red-500/5 border border-red-500/20 rounded-xl text-center space-y-4">
          <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
          <h2 className="text-base font-bold text-white">Execution Error</h2>
          <p className="text-xs text-zinc-400">{canvasError || 'Failed to display workflow.'}</p>
          <Link href="/workflows" className="inline-flex text-xs text-indigo-400 font-bold hover:underline">
            Back to Workflows
          </Link>
        </div>
      </DashboardLayout>
    );
  }

  const webhookTrigger = workflow.triggers.find(t => t.type === 'webhook');

  // SELECTED STEP CONFIG DETAILS FOR RENDER
  const selectedStep = workflow.steps.find(s => s.id === selectedStepId);

  return (
    <DashboardLayout>
      <div className="flex flex-col h-[calc(100vh-80px)] max-w-6xl mx-auto space-y-6">
        
        {/* 1. Builder Sub-header */}
        <div className="flex justify-between items-center border-b border-[#1f1f2e] pb-4 shrink-0">
          <div className="flex items-center gap-3">
            <Link
              href="/workflows"
              className="p-2 rounded-lg bg-[#0c0c12] hover:bg-[#181824] border border-[#1f1f2e] text-zinc-400 hover:text-zinc-200 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div>
              <h1 className="text-lg font-black text-white flex items-center gap-2">
                {workflow.name}
              </h1>
              <p className="text-zinc-500 text-[10px] uppercase font-bold tracking-wider">
                {runId ? `Execution Monitor (Run #${runId.slice(0, 8).toUpperCase()})` : 'Workflow Builder'}
              </p>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2">
            {runId ? (
              // Monitor Back button
              <Link
                href={`/workflows/${workflowId}`}
                className="px-3.5 py-1.5 bg-[#181824] hover:bg-[#212132] border border-[#1f1f2e] rounded-lg text-xs font-semibold text-zinc-300 transition-colors"
              >
                Open Builder
              </Link>
            ) : (
              role !== 'viewer' && (
                <button
                  onClick={handleTriggerRun}
                  disabled={triggering}
                  className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:bg-indigo-600/50 text-white font-semibold rounded-lg text-sm transition-colors cursor-pointer"
                >
                  {triggering ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-current" />}
                  Execute Run
                </button>
              )
            )}
          </div>
        </div>

        {/* 2. Main Work Area (Split Panel: Left=Timeline/Builder, Right=Detail Config) */}
        <div className="flex-1 flex flex-col md:flex-row gap-6 min-h-0">
          
          {/* LEFT COLUMN: The Sequence Canvas / Execution Monitor */}
          <div className="flex-1 overflow-y-auto pr-2 space-y-6">
            
            {/* IF MONITOR MODE: SHOW STATUS BANNER & APPROVAL TRIGGER */}
            {runId && (
              <div className="space-y-4">
                {/* Status Bar */}
                <div className={`p-4 rounded-xl border flex items-center justify-between shadow-lg ${
                  runStatus === 'completed' ? 'bg-emerald-500/5 border-emerald-500/20' :
                  runStatus === 'failed' ? 'bg-red-500/5 border-red-500/20' :
                  runStatus === 'paused' ? 'bg-amber-500/5 border-amber-500/20' :
                  'bg-blue-500/5 border-blue-500/20 glow-active'
                }`}>
                  <div className="flex items-center gap-3">
                    {runStatus === 'completed' && <CheckCircle2 className="w-5 h-5 text-emerald-400" />}
                    {runStatus === 'failed' && <XCircle className="w-5 h-5 text-red-400" />}
                    {runStatus === 'paused' && <Pause className="w-5 h-5 text-amber-400" />}
                    {runStatus === 'running' && <Loader2 className="w-5 h-5 text-blue-400 animate-spin" />}
                    <div>
                      <h3 className="text-sm font-semibold text-white">
                        Run status: <span className="uppercase">{runStatus}</span>
                      </h3>
                      <p className="text-xs text-zinc-500">
                        {runStatus === 'paused' && 'Workflow paused at approval gate.'}
                        {runStatus === 'running' && 'Sequencer processing agent steps.'}
                        {runStatus === 'completed' && 'Run finished successfully.'}
                        {runStatus === 'failed' && (runError || 'Execution failed.')}
                      </p>
                    </div>
                  </div>

                  {/* Quick action button for approvals */}
                  {runStatus === 'paused' && (
                    <div>
                      {role !== 'viewer' ? (
                        <button
                          onClick={() => {
                            const pausedStep = stepRuns.find(sr => sr.status === 'paused');
                            if (pausedStep) handleApproveStep(pausedStep.id);
                          }}
                          disabled={approvingId !== null}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-400 disabled:bg-amber-500/50 text-black font-bold rounded-lg text-xs transition-colors cursor-pointer"
                        >
                          {approvingId ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Approve & Resume'}
                        </button>
                      ) : (
                        <span className="text-[10px] text-amber-500 font-semibold italic">Requires Owner/Editor Role</span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* THE VISUAL TIMELINE */}
            <div className="relative">
              {/* Vertical connecting line */}
              <div className="absolute left-7 top-4 bottom-4 w-0.5 bg-[#1f1f2e] z-0" />

              <div className="space-y-6 relative z-10">
                {runId ? (
                  /* --- Execution Monitor Timeline --- */
                  stepRuns.length === 0 ? (
                    <div className="p-8 text-center text-zinc-500">Waiting for live step feeds...</div>
                  ) : (
                    stepRuns.map((sr, index) => {
                      const isActive = sr.status === 'running';
                      const isCompleted = sr.status === 'completed' || sr.status === 'approved';
                      const isFailed = sr.status === 'failed';
                      const isPaused = sr.status === 'paused';
                      const isSkipped = sr.status === 'skipped';

                      return (
                        <div
                          key={sr.id}
                          onClick={() => setSelectedStepRunId(selectedStepRunId === sr.id ? null : sr.id)}
                          className={`flex items-start gap-4 p-4 rounded-xl border transition-all cursor-pointer ${
                            selectedStepRunId === sr.id ? 'bg-[#181824] border-indigo-500/50' : 'bg-[#0c0c12] border-[#1f1f2e] hover:border-zinc-700/50'
                          }`}
                        >
                          {/* Step state indicator */}
                          <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 border text-xs font-bold ${
                            isCompleted ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' :
                            isFailed ? 'bg-red-500/10 text-red-400 border-red-500/20' :
                            isPaused ? 'bg-amber-500/10 text-amber-400 border-amber-500/20 animate-pulse' :
                            isSkipped ? 'bg-zinc-800 text-zinc-500 border-[#1f1f2e]' :
                            isActive ? 'bg-blue-500/10 text-blue-400 border-blue-500/20 animate-pulse' :
                            'bg-[#181824] text-zinc-500 border-[#1f1f2e]'
                          }`}>
                            {index + 1}
                          </div>

                          <div className="flex-1 space-y-2 min-w-0">
                            <div className="flex justify-between items-start">
                              <div>
                                <h3 className="text-sm font-semibold text-zinc-200 flex items-center gap-1.5">
                                  {getStepIcon(sr.step.type)}
                                  {sr.step.name}
                                </h3>
                                <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-wider mt-0.5">
                                  {getStepLabel(sr.step.type)}
                                </p>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] text-zinc-600">
                                  {sr.completed_at && sr.started_at
                                    ? `${((new Date(sr.completed_at).getTime() - new Date(sr.started_at).getTime()) / 1000).toFixed(1)}s`
                                    : ''}
                                </span>
                                {getStatusBadge(sr.status)}
                              </div>
                            </div>

                            {/* Detailed input/output logs (Toggle expandable) */}
                            {selectedStepRunId === sr.id && (
                              <div className="pt-3 border-t border-[#1f1f2e] space-y-3 text-xs animate-slide-in">
                                {sr.input && (
                                  <div className="space-y-1">
                                    <div className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">Input Payload</div>
                                    <pre className="p-3 bg-[#07070b] border border-[#1f1f2e] rounded-lg text-[10px] font-mono text-zinc-400 overflow-x-auto whitespace-pre-wrap">
                                      {JSON.stringify(sr.input, null, 2)}
                                    </pre>
                                  </div>
                                )}
                                {sr.output && (
                                  <div className="space-y-1">
                                    <div className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">Output Result</div>
                                    <pre className="p-3 bg-[#07070b] border border-[#1f1f2e] rounded-lg text-[10px] font-mono text-zinc-300 overflow-x-auto whitespace-pre-wrap">
                                      {typeof sr.output === 'object' ? JSON.stringify(sr.output, null, 2) : String(sr.output)}
                                    </pre>
                                  </div>
                                )}
                                {sr.error && (
                                  <div className="space-y-1">
                                    <div className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">Error Details</div>
                                    <div className="p-3 bg-red-950/20 border border-red-500/20 rounded-lg font-mono text-red-400">
                                      {sr.error}
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )
                ) : (
                  /* --- Standard Workflow Builder Timeline --- */
                  workflow.steps.map((step, index) => (
                    <div
                      key={step.id}
                      onClick={() => setSelectedStepId(selectedStepId === step.id ? null : step.id)}
                      className={`flex items-start gap-4 p-4 rounded-xl border transition-all cursor-pointer ${
                        selectedStepId === step.id ? 'bg-[#181824] border-indigo-500/50' : 'bg-[#0c0c12] border-[#1f1f2e] hover:border-zinc-700/50'
                      }`}
                    >
                      {/* Step index */}
                      <div className="w-8 h-8 rounded-full bg-[#181824] text-zinc-400 border border-[#1f1f2e] flex items-center justify-center shrink-0 text-xs font-black">
                        {String(index + 1).padStart(2, '0')}
                      </div>

                      <div className="flex-1 space-y-1 min-w-0">
                        <div className="flex justify-between items-center">
                          <div>
                            <h3 className="text-sm font-bold text-zinc-200 flex items-center gap-1.5">
                              {getStepIcon(step.type)}
                              {step.name}
                            </h3>
                            <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-wider">
                              {getStepLabel(step.type)}
                            </p>
                          </div>

                          {/* Control arrows & deletion buttons */}
                          {role !== 'viewer' && (
                            <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
                              <button
                                onClick={() => moveStep(index, 'up')}
                                disabled={index === 0}
                                className="p-1 rounded text-zinc-500 hover:text-zinc-300 hover:bg-[#181824] disabled:opacity-30 cursor-pointer"
                              >
                                <ChevronUp className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => moveStep(index, 'down')}
                                disabled={index === workflow.steps.length - 1}
                                className="p-1 rounded text-zinc-500 hover:text-zinc-300 hover:bg-[#181824] disabled:opacity-30 cursor-pointer"
                              >
                                <ChevronDown className="w-4 h-4" />
                              </button>
                              <button
                                onClick={(e) => deleteStep(step.id, e)}
                                className="p-1 rounded text-red-500 hover:text-white hover:bg-red-600/10 transition-colors ml-1 cursor-pointer"
                                title="Remove Step"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Canvas buttons */}
            {!runId && role !== 'viewer' && (
              <button
                onClick={() => setShowAddStepModal(true)}
                className="w-full py-3.5 border border-dashed border-[#1f1f2e] hover:border-indigo-500/50 hover:bg-indigo-500/5 rounded-xl flex items-center justify-center gap-2 text-xs text-zinc-500 hover:text-indigo-400 font-bold transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add Workflow Step
              </button>
            )}
          </div>

          {/* RIGHT COLUMN: The Master-Detail config side panel */}
          <div className="w-full md:w-80 shrink-0 bg-[#0c0c12] border border-[#1f1f2e] rounded-xl overflow-hidden flex flex-col h-full max-h-[70vh] md:max-h-none">
            
            {/* Header */}
            <div className="px-4 py-3 bg-[#181824] border-b border-[#1f1f2e] text-xs font-bold text-zinc-200 uppercase tracking-wider flex items-center justify-between">
              <span>Configuration</span>
              {selectedStep && <span className="text-[10px] bg-indigo-500/10 text-indigo-400 px-1.5 py-0.5 rounded font-semibold">{getStepLabel(selectedStep.type)}</span>}
            </div>

            {/* Inner scroll details */}
            <div className="flex-1 p-4 overflow-y-auto space-y-4">
              {runId ? (
                /* Detail for live execution click logs */
                <div className="text-xs text-zinc-500 leading-relaxed text-center pt-8">
                  Click on any step run on the left timeline to view its runtime inputs, outputs, execution duration, and error codes.
                </div>
              ) : selectedStep ? (
                /* Configuration Form for Selected Step */
                <StepConfigEditor
                  step={selectedStep}
                  role={role}
                  saving={saving}
                  onSave={(name, config) => saveStepConfig(selectedStep.id, name, config)}
                />
              ) : (
                /* Defaults: Trigger / Webhook Information */
                <div className="space-y-4 text-xs">
                  <div>
                    <h3 className="font-bold text-zinc-200 mb-1 text-sm">Triggers</h3>
                    <p className="text-zinc-500">Configure how this workflow can be executed.</p>
                  </div>

                  {webhookTrigger ? (
                    <div className="p-3 bg-[#181824] border border-[#1f1f2e] rounded-lg space-y-2">
                      <div className="flex items-center justify-between text-indigo-400 font-semibold text-[11px]">
                        <span className="flex items-center gap-1.5">
                          <Globe className="w-3.5 h-3.5" />
                          Webhook Trigger
                        </span>
                        <span className="text-[9px] bg-indigo-500/10 px-1.5 py-0.5 rounded uppercase">Active</span>
                      </div>
                      
                      <div className="space-y-1">
                        <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-wider">HTTP POST endpoint</span>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            readOnly
                            value={`${typeof window !== 'undefined' ? window.location.origin : ''}/api/webhook/trigger`}
                            className="w-full bg-[#0c0c12] border border-[#1f1f2e] rounded px-2 py-1 text-[10px] font-mono text-zinc-400 focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-wider">Secret token</span>
                        <div className="flex gap-1">
                          <input
                            type="password"
                            readOnly
                            value={JSON.parse(webhookTrigger.config).secret || 'acme_webhook_secret_key_123'}
                            className="w-full bg-[#0c0c12] border border-[#1f1f2e] rounded px-2 py-1 text-[10px] font-mono text-zinc-400 focus:outline-none"
                          />
                          <button
                            onClick={() => copyWebhookUrl(webhookTrigger)}
                            className="p-1 bg-[#212132] hover:bg-[#2c2c44] border border-[#1f1f2e] rounded text-zinc-300 transition-colors cursor-pointer"
                            title="Copy webhook URL with secret key"
                          >
                            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>
                      
                      <div className="text-[10px] text-zinc-500 border-t border-[#1f1f2e] pt-2 mt-1">
                        Send a POST payload with <code className="font-mono text-[9px] text-zinc-300">workflow_id</code> and <code className="font-mono text-[9px] text-zinc-300">input</code>.
                      </div>
                    </div>
                  ) : (
                    <div className="p-3 bg-[#181824]/50 border border-dashed border-[#1f1f2e] rounded-lg text-center text-zinc-600">
                      No webhook trigger configured. Add one by mutation if needed.
                    </div>
                  )}

                  <div className="pt-2 border-t border-[#1f1f2e] text-[10px] text-zinc-500">
                    To configure a step, click on the step card in the workflow canvas.
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 3. Command Picker step picker modal */}
        {showAddStepModal && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-[#0c0c12] border border-[#1f1f2e] rounded-xl w-full max-w-md overflow-hidden shadow-2xl p-6 relative">
              <button
                onClick={() => setShowAddStepModal(false)}
                className="absolute top-4 right-4 p-2 text-zinc-400 hover:text-zinc-200"
              >
                <X className="w-5 h-5" />
              </button>

              <h2 className="text-base font-bold text-white mb-1">Pick a Step Type</h2>
              <p className="text-xs text-zinc-500 mb-4">Add a new execution unit to the workflow canvas.</p>

              <div className="space-y-2">
                {[
                  { type: 'llm_call', label: 'LLM Call', desc: 'Call an AI model with prompts', icon: <Sparkles className="w-4 h-4 text-indigo-400" />, restrict: false },
                  { type: 'http_request', label: 'HTTP Request', desc: 'Call any JSON / text REST API', icon: <Globe className="w-4 h-4 text-cyan-400" />, restrict: false },
                  { type: 'conditional_branch', label: 'Conditional Branch', desc: 'Branch execution path dynamically', icon: <Split className="w-4 h-4 text-amber-400" />, restrict: false },
                  { type: 'approval_gate', label: 'Approval Gate', desc: 'Pause sequencer for human ok', icon: <UserCheck className="w-4 h-4 text-purple-400" />, restrict: false },
                  { type: 'db_write', label: 'DB Write', desc: 'Log output key-values into database', icon: <Database className="w-4 h-4 text-emerald-400" />, restrict: true },
                  { type: 'notify', label: 'Notify', desc: 'Write output message notice', icon: <Bell className="w-4 h-4 text-pink-400" />, restrict: true },
                ].map((item) => {
                  const isDisabled = item.restrict && role === 'editor';
                  return (
                    <button
                      key={item.type}
                      disabled={isDisabled}
                      onClick={() => addStep(item.type)}
                      className={`w-full flex items-center justify-between p-3.5 border rounded-lg text-left transition-all ${
                        isDisabled
                          ? 'opacity-40 bg-zinc-950/20 border-[#1f1f2e] cursor-not-allowed'
                          : 'bg-[#181824] border-[#1f1f2e] hover:border-indigo-500/50 hover:bg-[#212132] cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-[#0c0c12] rounded-lg border border-[#1f1f2e]">{item.icon}</div>
                        <div>
                          <div className="text-xs font-bold text-zinc-200">{item.label}</div>
                          <div className="text-[10px] text-zinc-500 mt-0.5">{item.desc}</div>
                        </div>
                      </div>
                      {item.restrict && (
                        <span className="text-[9px] bg-red-500/10 text-red-400 px-1.5 py-0.5 rounded font-bold uppercase">
                          Owner Only
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}

// Sub-component: Form Editor for Step Configuration
function StepConfigEditor({
  step,
  role,
  saving,
  onSave
}: {
  step: Step;
  role: string | null;
  saving: boolean;
  onSave: (name: string, config: any) => void;
}) {
  const [name, setName] = useState(step.name);
  const [config, setConfig] = useState<any>({});

  useEffect(() => {
    setName(step.name);
    try {
      setConfig(JSON.parse(step.config));
    } catch (err) {
      setConfig({});
    }
  }, [step]);

  const handleChange = (key: string, value: any) => {
    const updated = { ...config, [key]: value };
    setConfig(updated);
    onSave(name, updated);
  };

  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setName(e.target.value);
    onSave(e.target.value, config);
  };

  const renderFields = () => {
    const isViewer = role === 'viewer';
    
    switch (step.type) {
      case 'llm_call':
        return (
          <>
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">Model</label>
              <select
                disabled={isViewer}
                value={config.model || 'gemini-2.5-flash'}
                onChange={(e) => handleChange('model', e.target.value)}
                className="w-full bg-[#0c0c12] border border-[#1f1f2e] rounded px-3 py-1.5 text-xs text-zinc-300 focus:outline-none"
              >
                <option value="gemini-2.5-flash">gemini-2.5-flash (Google)</option>
                <option value="llama-3.1-8b">llama-3.1-8b (Groq)</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider flex justify-between">
                <span>Prompt</span>
                <span className="text-[9px] text-zinc-600 lowercase font-medium">Use {"{{input.message}}"}</span>
              </label>
              <textarea
                disabled={isViewer}
                value={config.prompt || ''}
                onChange={(e) => handleChange('prompt', e.target.value)}
                rows={5}
                className="w-full bg-[#0c0c12] border border-[#1f1f2e] rounded px-3 py-1.5 text-xs text-zinc-300 font-mono resize-none focus:outline-none"
                placeholder="Analyze feedback: {{input.message}}"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider flex justify-between">
                <span>Temperature</span>
                <span>{config.temperature || 0.3}</span>
              </label>
              <input
                disabled={isViewer}
                type="range"
                min="0"
                max="1"
                step="0.1"
                value={config.temperature || 0.3}
                onChange={(e) => handleChange('temperature', parseFloat(e.target.value))}
                className="w-full accent-indigo-500 cursor-pointer"
              />
            </div>
          </>
        );

      case 'http_request':
        return (
          <>
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">Method</label>
              <select
                disabled={isViewer}
                value={config.method || 'GET'}
                onChange={(e) => handleChange('method', e.target.value)}
                className="w-full bg-[#0c0c12] border border-[#1f1f2e] rounded px-3 py-1.5 text-xs text-zinc-300 focus:outline-none"
              >
                <option value="GET">GET</option>
                <option value="POST">POST</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">URL</label>
              <input
                disabled={isViewer}
                type="text"
                value={config.url || ''}
                onChange={(e) => handleChange('url', e.target.value)}
                className="w-full bg-[#0c0c12] border border-[#1f1f2e] rounded px-3 py-1.5 text-xs text-zinc-300 focus:outline-none"
                placeholder="https://api.com/enrich"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">Headers (JSON string)</label>
              <textarea
                disabled={isViewer}
                value={config.headers || '{}'}
                onChange={(e) => handleChange('headers', e.target.value)}
                rows={3}
                className="w-full bg-[#0c0c12] border border-[#1f1f2e] rounded px-3 py-1.5 text-xs text-zinc-300 font-mono resize-none focus:outline-none"
                placeholder='{"Authorization": "Bearer key"}'
              />
            </div>
            {config.method === 'POST' && (
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">Body</label>
                <textarea
                  disabled={isViewer}
                  value={config.body || ''}
                  onChange={(e) => handleChange('body', e.target.value)}
                  rows={4}
                  className="w-full bg-[#0c0c12] border border-[#1f1f2e] rounded px-3 py-1.5 text-xs text-zinc-300 font-mono resize-none focus:outline-none"
                  placeholder='{"message": "{{steps.Sentiment Analysis.output}}"}'
                />
              </div>
            )}
          </>
        );

      case 'conditional_branch':
        return (
          <>
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider flex justify-between">
                <span>Field to Evaluate</span>
                <span className="text-[9px] text-zinc-600 lowercase font-medium">previous step name</span>
              </label>
              <input
                disabled={isViewer}
                type="text"
                value={config.field || ''}
                onChange={(e) => handleChange('field', e.target.value)}
                className="w-full bg-[#0c0c12] border border-[#1f1f2e] rounded px-3 py-1.5 text-xs text-zinc-300 focus:outline-none"
                placeholder="e.g. Sentiment Analysis"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">Operator</label>
              <select
                disabled={isViewer}
                value={config.operator || 'contains'}
                onChange={(e) => handleChange('operator', e.target.value)}
                className="w-full bg-[#0c0c12] border border-[#1f1f2e] rounded px-3 py-1.5 text-xs text-zinc-300 focus:outline-none"
              >
                <option value="contains">contains</option>
                <option value="equals">equals</option>
                <option value="not_equals">not equals</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">Target Value</label>
              <input
                disabled={isViewer}
                type="text"
                value={config.value || ''}
                onChange={(e) => handleChange('value', e.target.value)}
                className="w-full bg-[#0c0c12] border border-[#1f1f2e] rounded px-3 py-1.5 text-xs text-zinc-300 focus:outline-none"
                placeholder="e.g. POSITIVE"
              />
            </div>
            <div className="p-3 bg-amber-500/5 border border-amber-500/20 rounded-lg text-[10px] text-amber-500 leading-normal mt-2">
              <strong>Branch Flow Path:</strong> If condition evaluates to FALSE, sequencer will skip subsequent steps and jump directly to DB Write.
            </div>
          </>
        );

      case 'approval_gate':
        return (
          <div className="p-3.5 bg-indigo-500/5 border border-indigo-500/20 rounded-lg text-xs leading-normal space-y-1 text-zinc-400">
            <h4 className="font-semibold text-zinc-200">Human approval gate</h4>
            <p>Execution sequencer will pause, setting workflow status to paused. An Owner or Editor must click approve in the live timeline to resume sequencer.</p>
          </div>
        );

      case 'db_write':
        return (
          <>
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">Output Logging Key</label>
              <input
                disabled={isViewer}
                type="text"
                value={config.key || ''}
                onChange={(e) => handleChange('key', e.target.value)}
                className="w-full bg-[#0c0c12] border border-[#1f1f2e] rounded px-3 py-1.5 text-xs text-zinc-300 focus:outline-none"
                placeholder="e.g. sentiment_log"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">Value Template</label>
              <input
                disabled={isViewer}
                type="text"
                value={config.value || ''}
                onChange={(e) => handleChange('value', e.target.value)}
                className="w-full bg-[#0c0c12] border border-[#1f1f2e] rounded px-3 py-1.5 text-xs text-zinc-300 focus:outline-none"
                placeholder="e.g. Sentiment Analysis"
              />
            </div>
          </>
        );

      case 'notify':
        return (
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">Notification Message</label>
            <textarea
              disabled={isViewer}
              value={config.message || ''}
              onChange={(e) => handleChange('message', e.target.value)}
              rows={4}
              className="w-full bg-[#0c0c12] border border-[#1f1f2e] rounded px-3 py-1.5 text-xs text-zinc-300 font-mono resize-none focus:outline-none"
              placeholder="Workflow output: {{steps.Sentiment Analysis.output}}"
            />
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="space-y-1.5">
        <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">Step Name</label>
        <input
          disabled={role === 'viewer'}
          type="text"
          value={name}
          onChange={handleNameChange}
          className="w-full bg-[#0c0c12] border border-[#1f1f2e] rounded px-3 py-1.5 text-xs text-zinc-200 focus:outline-none font-bold"
        />
      </div>

      <div className="border-t border-[#1f1f2e] pt-4 space-y-4">
        {renderFields()}
      </div>

      {saving && (
        <div className="flex items-center gap-1.5 text-[10px] text-zinc-500 font-semibold justify-end">
          <Loader2 className="w-3 h-3 animate-spin" />
          Saving...
        </div>
      )}
    </div>
  );
}

export default function WorkflowBuilderPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <React.Suspense fallback={
      <div className="flex flex-col items-center justify-center min-h-screen bg-[#050508] text-zinc-300">
        <Loader2 className="w-10 h-10 animate-spin text-indigo-500 mb-4" />
        <p className="text-xs font-semibold uppercase tracking-wider">Loading workflow settings...</p>
      </div>
    }>
      <WorkflowBuilderCanvas params={params} />
    </React.Suspense>
  );
}
