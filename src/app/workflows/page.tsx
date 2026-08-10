'use client';

import React, { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { DashboardLayout } from '@/components/layout/dashboard-layout';
import { fetchGraphQL } from '@/lib/graphql-client';
import {
  GitBranch,
  Play,
  Settings,
  Trash2,
  Plus,
  Loader2,
  X,
  AlertCircle
} from 'lucide-react';
import Link from 'next/link';

interface Workflow {
  id: string;
  name: string;
  description: string;
  steps: { id: string }[];
  latestRun?: {
    id: string;
    status: string;
    createdAt: string;
  };
}

function WorkflowsList() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, organization, role } = useAuth();
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [loading, setLoading] = useState(true);
  const [triggeringId, setTriggeringId] = useState<string | null>(null);
  
  // New workflow modal state
  const [showModal, setShowModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);
  const [modalLoading, setModalLoading] = useState(false);

  const loadWorkflows = async () => {
    if (!organization) return;
    setLoading(true);
    try {
      const query = `
        query GetWorkflows($orgId: String!) {
          workflows(orgId: $orgId) {
            id
            name
            description
            steps {
              id
            }
            latestRun {
              id
              status
              createdAt
            }
          }
        }
      `;
      const res = await fetchGraphQL(query, { orgId: organization.id }, user?.id);
      if (res && res.__error) {
        console.error('Failed to load workflows:', res.__error);
      } else {
        setWorkflows(res.workflows);
      }
    } catch (err) {
      console.error('Failed to load workflows:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWorkflows();
  }, [organization?.id, user?.id]);

  useEffect(() => {
    if (searchParams.get('new') === 'true') {
      setShowModal(true);
    }
  }, [searchParams]);

  const handleRunWorkflow = async (workflowId: string, e: React.MouseEvent) => {
    e.preventDefault();
    if (role === 'viewer') return;
    
    setTriggeringId(workflowId);
    try {
      const mutation = `
        mutation TriggerRun($workflowId: String!) {
          triggerWorkflowRun(workflowId: $workflowId) {
            id
            status
          }
        }
      `;
      const res = await fetchGraphQL(mutation, { workflowId }, user?.id);
      const runId = res.triggerWorkflowRun.id;
      alert('Workflow execution started successfully!');
      router.push(`/workflows/${workflowId}?runId=${runId}`);
    } catch (err: any) {
      alert(err.message || 'Failed to start workflow');
    } finally {
      setTriggeringId(null);
    }
  };

  const handleDeleteWorkflow = async (workflowId: string, e: React.MouseEvent) => {
    e.preventDefault();
    if (role !== 'owner') return;

    if (!confirm('Are you absolutely sure you want to delete this workflow? This cannot be undone.')) return;

    try {
      const mutation = `
        mutation Delete($id: String!) {
          deleteWorkflow(id: $id)
        }
      `;
      await fetchGraphQL(mutation, { id: workflowId }, user?.id);
      setWorkflows(workflows.filter(w => w.id !== workflowId));
      alert('Workflow deleted successfully.');
    } catch (err: any) {
      alert(err.message || 'Failed to delete workflow');
    }
  };

  const handleCreateWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (role === 'viewer' || !newName || !organization) return;

    setModalLoading(true);
    setModalError(null);

    try {
      const mutation = `
        mutation Create($orgId: String!, $name: String!, $description: String) {
          createWorkflow(orgId: $orgId, name: $name, description: $description) {
            id
          }
        }
      `;
      const res = await fetchGraphQL(mutation, {
        orgId: organization.id,
        name: newName,
        description: newDesc
      }, user?.id);

      const workflowId = res.createWorkflow.id;
      setShowModal(false);
      router.push(`/workflows/${workflowId}`);
    } catch (err: any) {
      setModalError(err.message || 'Failed to create workflow');
    } finally {
      setModalLoading(false);
    }
  };

  const getStatusBadge = (status: string) => {
    const styles: Record<string, string> = {
      completed: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
      failed: 'bg-red-500/10 text-red-400 border-red-500/20',
      running: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
      paused: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
    };
    return (
      <span className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold border ${styles[status] || 'bg-zinc-500/10 text-zinc-400'}`}>
        {status}
      </span>
    );
  };

  return (
    <DashboardLayout>
      <div className="max-w-6xl mx-auto space-y-6">
        
        {/* Header */}
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">Workflows</h1>
            <p className="text-zinc-500 text-xs mt-1">Manage and monitor your automated AI processes.</p>
          </div>

          {role !== 'viewer' && (
            <button
              onClick={() => setShowModal(true)}
              className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-lg text-sm transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create Workflow
            </button>
          )}
        </div>

        {/* Content list */}
        {loading ? (
          <div className="space-y-4 animate-pulse">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="h-24 bg-[#0c0c12] border border-[#1f1f2e] rounded-xl" />
            ))}
          </div>
        ) : workflows.length === 0 ? (
          /* Empty State */
          <div className="bg-[#0c0c12] border border-[#1f1f2e] rounded-xl p-16 text-center space-y-4 shadow-xl">
            <div className="p-4 bg-[#181824] border border-[#1f1f2e] rounded-full inline-flex text-zinc-600 mx-auto">
              <GitBranch className="w-8 h-8" />
            </div>
            <div className="max-w-sm mx-auto space-y-1">
              <h3 className="text-lg font-bold text-zinc-200">No workflows yet</h3>
              <p className="text-xs text-zinc-500">
                Build your first AI workflow and automate multi-step tasks with AI.
              </p>
            </div>
            {role !== 'viewer' && (
              <button
                onClick={() => setShowModal(true)}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-lg text-sm transition-colors cursor-pointer"
              >
                Create Workflow
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {workflows.map((wf) => (
              <div
                key={wf.id}
                onClick={() => router.push(`/workflows/${wf.id}`)}
                className="bg-[#0c0c12] border border-[#1f1f2e] hover:border-zinc-700/50 p-6 rounded-xl flex flex-col md:flex-row justify-between items-start md:items-center gap-6 shadow-md transition-all cursor-pointer group"
              >
                <div className="space-y-2 min-w-0 flex-1">
                  <div className="flex items-center gap-3">
                    <h2 className="text-base font-bold text-zinc-100 group-hover:text-indigo-400 transition-colors">
                      {wf.name}
                    </h2>
                    <span className="text-[10px] text-zinc-400 font-medium px-2 py-0.5 rounded bg-[#181824]">
                      {wf.steps.length} steps
                    </span>
                  </div>
                  <p className="text-xs text-zinc-500 line-clamp-2 pr-4">{wf.description || 'No description provided.'}</p>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  {wf.latestRun && (
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-zinc-600 font-medium">Last Run:</span>
                      {getStatusBadge(wf.latestRun.status)}
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    {role !== 'viewer' && (
                      <button
                        onClick={(e) => handleRunWorkflow(wf.id, e)}
                        disabled={triggeringId === wf.id}
                        className="p-2 rounded-lg bg-indigo-600/10 hover:bg-indigo-600 text-indigo-400 hover:text-white transition-colors cursor-pointer"
                        title="Trigger manual run"
                      >
                        <Play className="w-4 h-4 fill-current" />
                      </button>
                    )}
                    <Link
                      href={`/workflows/${wf.id}`}
                      className="p-2 rounded-lg bg-[#181824] hover:bg-[#212132] text-zinc-400 hover:text-zinc-200 transition-colors"
                      title="Open builder canvas"
                    >
                      <Settings className="w-4 h-4" />
                    </Link>
                    {role === 'owner' && (
                      <button
                        onClick={(e) => handleDeleteWorkflow(wf.id, e)}
                        className="p-2 rounded-lg bg-red-500/10 hover:bg-red-600 text-red-400 hover:text-white transition-colors cursor-pointer"
                        title="Delete workflow"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Create Workflow Modal */}
        {showModal && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-[#0c0c12] border border-[#1f1f2e] rounded-xl w-full max-w-lg overflow-hidden shadow-2xl p-6 relative">
              <button
                onClick={() => {
                  setShowModal(false);
                  router.replace('/workflows');
                }}
                className="absolute top-4 right-4 p-2 text-zinc-400 hover:text-zinc-200"
              >
                <X className="w-5 h-5" />
              </button>

              <h2 className="text-xl font-bold text-white mb-2">Create New Workflow</h2>
              <p className="text-xs text-zinc-500 mb-4">Set up a workflow canvas to automate your AI agents.</p>

              {modalError && (
                <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg text-xs text-red-400 mb-4 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  {modalError}
                </div>
              )}

              <form onSubmit={handleCreateWorkflow} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-400">Workflow Name</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Customer Sentiment Automation"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    className="w-full px-4 py-2.5 bg-[#181824] border border-[#1f1f2e] rounded-lg text-sm outline-none focus:border-indigo-500 transition-all text-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-400">Description</label>
                  <textarea
                    placeholder="Optional details about this workflow..."
                    value={newDesc}
                    onChange={(e) => setNewDesc(e.target.value)}
                    rows={3}
                    className="w-full px-4 py-2.5 bg-[#181824] border border-[#1f1f2e] rounded-lg text-sm outline-none focus:border-indigo-500 transition-all text-white resize-none"
                  />
                </div>

                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowModal(false);
                      router.replace('/workflows');
                    }}
                    className="px-4 py-2 bg-[#181824] hover:bg-[#212132] border border-[#1f1f2e] text-zinc-300 font-semibold rounded-lg text-sm transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={modalLoading || !newName}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:bg-indigo-600/50 text-white font-semibold rounded-lg text-sm transition-colors cursor-pointer flex items-center gap-1.5"
                  >
                    {modalLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                    Create
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}

export default function WorkflowsPage() {
  return (
    <React.Suspense fallback={
      <div className="flex flex-col items-center justify-center min-h-screen bg-[#050508] text-zinc-300">
        <Loader2 className="w-10 h-10 animate-spin text-indigo-500 mb-4" />
        <p className="text-sm text-zinc-500 font-medium">Loading workflows...</p>
      </div>
    }>
      <WorkflowsList />
    </React.Suspense>
  );
}
