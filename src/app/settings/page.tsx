'use client';

import React, { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { DashboardLayout } from '@/components/layout/dashboard-layout';
import { fetchGraphQL } from '@/lib/graphql-client';
import {
  Users,
  Shield,
  UserPlus,
  Loader2,
  Mail,
  Zap,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';

interface Member {
  id: string;
  name: string;
  email: string;
  role: string;
  createdAt: string;
}

export default function SettingsPage() {
  const { user, organization, role } = useAuth();
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Add member states
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('editor');
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);

  const loadMembers = async () => {
    if (!organization) return;
    setLoading(true);
    try {
      const query = `
        query GetMembers($orgId: String!) {
          organizationMembers(orgId: $orgId) {
            id
            orgId
            userId
            role
            createdAt
            name
            email
          }
        }
      `;
      const res = await fetchGraphQL(query, { orgId: organization.id }, user?.id);
      if (res && res.__error) {
        console.error('Failed to load members:', res.__error);
      } else {
        setMembers(res.organizationMembers);
      }
    } catch (err) {
      console.error('Failed to load members:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMembers();
  }, [organization?.id, user?.id]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (role !== 'owner' || !inviteEmail || !organization) return;

    setInviteLoading(true);
    setInviteError(null);

    // Simulate adding member by querying / updating the database
    // We can insert directly if we write a custom mutation or use a rest/graphql mutation.
    // Let's create a simulated user id and insert into org_members!
    try {
      const email = inviteEmail.toLowerCase().trim();
      const generatedUserId = `user-${Buffer.from(email).toString('hex').slice(0, 10)}`;

      // Since we don't have a specific mutation in the base GraphQL engine for adding members, 
      // let's call a custom API route `/api/members/invite` to write to SQLite.
      const res = await fetch('/api/members/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orgId: organization.id,
          userId: generatedUserId,
          role: inviteRole,
          email,
        }),
      });

      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Failed to add member');

      alert('Member added successfully!');
      setInviteEmail('');
      loadMembers();
    } catch (err: any) {
      setInviteError(err.message || 'Invitation failed');
    } finally {
      setInviteLoading(false);
    }
  };

  const getRoleBadge = (roleStr: string) => {
    const badges: Record<string, string> = {
      owner: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20',
      editor: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20',
      viewer: 'bg-zinc-500/10 text-zinc-400 border-zinc-500/20',
    };
    return (
      <span className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold border ${badges[roleStr] || badges.viewer}`}>
        {roleStr}
      </span>
    );
  };

  return (
    <DashboardLayout>
      <div className="max-w-4xl mx-auto space-y-8">
        
        {/* Header */}
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Organization Settings</h1>
          <p className="text-zinc-500 text-xs mt-1">Configure profile details and manage organization members.</p>
        </div>

        {/* Quota & Organization details */}
        {organization && (
          <div className="bg-[#0c0c12] border border-[#1f1f2e] rounded-xl p-6 space-y-4">
            <h2 className="text-sm font-bold text-zinc-200 uppercase tracking-wider flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-indigo-400" />
              Usage & Quotas
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-1">
                <span className="text-xs text-zinc-500">Organization ID</span>
                <div className="text-xs font-mono text-zinc-300 p-2 bg-[#181824] rounded border border-[#1f1f2e]">
                  {organization.id}
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-xs text-zinc-500">Quota Used</span>
                <div className="text-sm font-bold text-zinc-200">
                  {organization.quotaUsed} / {organization.quotaLimit} runs processed
                </div>
                <div className="w-full bg-[#181824] rounded-full h-2 mt-1.5 overflow-hidden">
                  <div
                    className="h-full bg-indigo-500 rounded-full"
                    style={{ width: `${(organization.quotaUsed / organization.quotaLimit) * 100}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Members Management split */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
          
          {/* Members List */}
          <div className="md:col-span-2 bg-[#0c0c12] border border-[#1f1f2e] rounded-xl overflow-hidden shadow-lg">
            <div className="px-6 py-4 border-b border-[#1f1f2e]">
              <h2 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                <Users className="w-4 h-4 text-indigo-400" />
                Team Members ({members.length})
              </h2>
            </div>

            {loading ? (
              <div className="p-12 text-center">
                <Loader2 className="w-6 h-6 animate-spin text-indigo-500 mx-auto" />
              </div>
            ) : (
              <div className="divide-y divide-[#1f1f2e]">
                {members.map((member) => (
                  <div key={member.id} className="px-6 py-4 flex justify-between items-center">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-zinc-200">{member.name}</span>
                        {getRoleBadge(member.role)}
                      </div>
                      <div className="text-xs text-zinc-500 flex items-center gap-1 truncate">
                        <Mail className="w-3.5 h-3.5" />
                        {member.email}
                      </div>
                    </div>
                    <div className="text-[10px] text-zinc-600 font-medium">
                      Joined {new Date(member.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Add member (Owner Only) */}
          <div className="bg-[#0c0c12] border border-[#1f1f2e] rounded-xl p-6 space-y-4">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
              <Shield className="w-4 h-4 text-indigo-400" />
              Invite Member
            </h3>

            {role !== 'owner' ? (
              <div className="p-4 bg-amber-500/5 border border-amber-500/20 rounded-lg text-xs text-amber-500 leading-normal">
                Only team <strong>Owners</strong> are authorized to invite and manage workspace members.
              </div>
            ) : (
              <form onSubmit={handleInvite} className="space-y-4 text-xs">
                {inviteError && (
                  <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg text-[10px] text-red-400 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    {inviteError}
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">Email Address</label>
                  <input
                    type="email"
                    required
                    placeholder="email@example.com"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    className="w-full px-3 py-2 bg-[#181824] border border-[#1f1f2e] rounded-lg text-xs outline-none focus:border-indigo-500 text-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">Role</label>
                  <select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value)}
                    className="w-full bg-[#181824] border border-[#1f1f2e] rounded-lg px-3 py-2 text-xs text-zinc-300 focus:outline-none"
                  >
                    <option value="editor">Editor (Write & Run)</option>
                    <option value="viewer">Viewer (Read Only)</option>
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={inviteLoading || !inviteEmail}
                  className="w-full flex items-center justify-center gap-1.5 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:bg-indigo-600/50 text-white font-semibold rounded-lg text-xs transition-colors cursor-pointer"
                >
                  {inviteLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserPlus className="w-3.5 h-3.5" />}
                  Add to Team
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
