'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { DashboardLayout } from '@/components/layout/dashboard-layout';
import { fetchGraphQL } from '@/lib/graphql-client';
import {
  Zap,
  GitBranch,
  Activity,
  CheckCircle,
  Clock,
  ArrowRight,
  Play,
  Settings,
  Plus
} from 'lucide-react';
import Link from 'next/link';

interface DashboardData {
  workflows: any[];
  usageStats: {
    totalRuns: number;
    successfulRuns: number;
    failedRuns: number;
    averageDuration: number;
    quotaLimit: number;
    quotaUsed: number;
  };
}

export default function DashboardPage() {
  const router = useRouter();
  const { user, organization, role } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [triggeringId, setTriggeringId] = useState<string | null>(null);

  const loadData = async () => {
    if (!organization) return;
    setLoading(true);
    try {
      const query = `
        query GetDashboardData($orgId: String!) {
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
          usageStats(orgId: $orgId) {
            totalRuns
            successfulRuns
            failedRuns
            averageDuration
            quotaLimit
            quotaUsed
          }
        }
      `;
      const res = await fetchGraphQL(query, { orgId: organization.id }, user?.id);
      if (res && res.__error) {
        console.error('Failed to load dashboard data:', res.__error);
      } else {
        setData(res);
      }
    } catch (err) {
      console.error('Failed to load dashboard data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [organization?.id, user?.id]);

  const handleRunWorkflow = async (workflowId: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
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
      
      // Toast notification simulation
      alert('Workflow started successfully!');
      
      router.push(`/workflows/${workflowId}?runId=${runId}`);
    } catch (err: any) {
      alert(err.message || 'Failed to start workflow');
    } finally {
      setTriggeringId(null);
    }
  };

  const getStatusBadge = (status: string) => {
    const styles: Record<string, string> = {
      completed: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
      failed: 'bg-red-500/10 text-red-400 border-red-500/20',
      running: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
      paused: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
      pending: 'bg-zinc-500/10 text-zinc-400 border-zinc-500/20',
    };
    return (
      <span className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold border ${styles[status] || styles.pending}`}>
        {status}
      </span>
    );
  };

  return (
    <DashboardLayout>
      <div className="max-w-6xl mx-auto space-y-8">
        
        {/* Greetings */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-white">
              Good morning, {user?.name.split(' ')[0]}
            </h1>
            <p className="text-zinc-500 text-sm mt-1">
              Workspace: <span className="text-zinc-300 font-medium">{organization?.name}</span> • Access level: <span className="text-indigo-400 font-medium">{role}</span>
            </p>
          </div>

          {role !== 'viewer' && (
            <Link
              href="/workflows?new=true"
              className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-lg text-sm transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              New Workflow
            </Link>
          )}
        </div>

        {loading ? (
          /* Skeleton Loader */
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6 animate-pulse">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="h-28 bg-[#0c0c12] border border-[#1f1f2e] rounded-xl" />
            ))}
            <div className="md:col-span-4 h-64 bg-[#0c0c12] border border-[#1f1f2e] rounded-xl" />
          </div>
        ) : data ? (
          <>
            {/* Stats Dashboard Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {/* Quota */}
              <div className="bg-[#0c0c12] border border-[#1f1f2e] p-6 rounded-xl space-y-2">
                <div className="flex justify-between items-center text-zinc-500">
                  <span className="text-sm font-semibold">Usage Quota</span>
                  <Zap className="w-4 h-4 text-indigo-400" />
                </div>
                <div className="text-2xl font-black text-white">
                  {data.usageStats.quotaUsed} <span className="text-zinc-600 text-sm font-normal">/ {data.usageStats.quotaLimit}</span>
                </div>
                <div className="w-full bg-[#181824] rounded-full h-1 mt-1 overflow-hidden">
                  <div
                    className="h-full bg-indigo-500 rounded-full"
                    style={{ width: `${Math.min(100, (data.usageStats.quotaUsed / data.usageStats.quotaLimit) * 100)}%` }}
                  />
                </div>
              </div>

              {/* Active Workflows */}
              <div className="bg-[#0c0c12] border border-[#1f1f2e] p-6 rounded-xl space-y-2">
                <div className="flex justify-between items-center text-zinc-500">
                  <span className="text-sm font-semibold">Active Workflows</span>
                  <GitBranch className="w-4 h-4 text-indigo-400" />
                </div>
                <div className="text-2xl font-black text-white">
                  {data.workflows.length}
                </div>
                <p className="text-[10px] text-zinc-600">Automated workflows running in organization</p>
              </div>

              {/* Runs This Month */}
              <div className="bg-[#0c0c12] border border-[#1f1f2e] p-6 rounded-xl space-y-2">
                <div className="flex justify-between items-center text-zinc-500">
                  <span className="text-sm font-semibold">Runs This Month</span>
                  <Activity className="w-4 h-4 text-indigo-400" />
                </div>
                <div className="text-2xl font-black text-white">
                  {data.usageStats.totalRuns}
                </div>
                <p className="text-[10px] text-zinc-600">Total executions processed including failures</p>
              </div>

              {/* Success Rate */}
              <div className="bg-[#0c0c12] border border-[#1f1f2e] p-6 rounded-xl space-y-2">
                <div className="flex justify-between items-center text-zinc-500">
                  <span className="text-sm font-semibold">Success Rate</span>
                  <CheckCircle className="w-4 h-4 text-emerald-400" />
                </div>
                <div className="text-2xl font-black text-white">
                  {data.usageStats.totalRuns > 0
                    ? `${Math.round((data.usageStats.successfulRuns / data.usageStats.totalRuns) * 100)}%`
                    : '100%'}
                </div>
                <p className="text-[10px] text-zinc-600">Ratio of successfully completed steps</p>
              </div>
            </div>

            {/* Recent Workflows */}
            <div className="bg-[#0c0c12] border border-[#1f1f2e] rounded-xl overflow-hidden shadow-xl">
              <div className="px-6 py-4 border-b border-[#1f1f2e] flex justify-between items-center">
                <div>
                  <h2 className="text-lg font-bold text-white">Recent Workflows</h2>
                  <p className="text-xs text-zinc-500">Edit, trigger or monitor workflows in this organization.</p>
                </div>
                <Link href="/workflows" className="text-xs text-indigo-400 hover:underline flex items-center gap-1">
                  View all
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              {data.workflows.length === 0 ? (
                /* Empty state */
                <div className="p-12 text-center space-y-4">
                  <GitBranch className="w-10 h-10 text-zinc-700 mx-auto" />
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-zinc-300">No workflows found</h3>
                    <p className="text-xs text-zinc-600">Create a workflow to start automating tasks.</p>
                  </div>
                  {role !== 'viewer' && (
                    <Link
                      href="/workflows?new=true"
                      className="inline-flex items-center gap-2 px-3 py-1.5 bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-400 font-semibold border border-indigo-500/20 rounded-lg text-xs transition-colors"
                    >
                      Build first workflow
                    </Link>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-[#1f1f2e]">
                  {data.workflows.slice(0, 5).map((wf) => (
                    <div
                      key={wf.id}
                      onClick={() => router.push(`/workflows/${wf.id}`)}
                      className="px-6 py-4 flex items-center justify-between hover:bg-[#11111a] transition-all cursor-pointer group"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-3">
                          <span className="text-sm font-semibold text-zinc-200 group-hover:text-indigo-400 transition-colors">
                            {wf.name}
                          </span>
                          <span className="text-[10px] text-zinc-500 font-medium px-2 py-0.5 rounded bg-[#181824]">
                            {wf.steps.length} steps
                          </span>
                        </div>
                        <p className="text-xs text-zinc-500 truncate max-w-lg">{wf.description || 'No description provided.'}</p>
                      </div>

                      <div className="flex items-center gap-4">
                        {wf.latestRun && (
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] text-zinc-500 font-medium hidden sm:inline">Last run:</span>
                            {getStatusBadge(wf.latestRun.status)}
                          </div>
                        )}
                        <div className="flex items-center gap-2">
                          {role !== 'viewer' && (
                            <button
                              onClick={(e) => handleRunWorkflow(wf.id, e)}
                              disabled={triggeringId === wf.id}
                              className="p-2 rounded-lg bg-indigo-600/10 hover:bg-indigo-600 text-indigo-400 hover:text-white transition-colors cursor-pointer disabled:bg-indigo-600/50"
                              title="Run manual trigger"
                            >
                              <Play className="w-3.5 h-3.5 fill-current" />
                            </button>
                          )}
                          <Link
                            href={`/workflows/${wf.id}`}
                            className="p-2 rounded-lg bg-[#181824] hover:bg-[#212132] text-zinc-400 hover:text-zinc-200 transition-colors"
                          >
                            <Settings className="w-3.5 h-3.5" />
                          </Link>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="p-8 text-center text-zinc-500">Failed to load dashboard data.</div>
        )}
      </div>
    </DashboardLayout>
  );
}
