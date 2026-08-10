'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import {
  LayoutDashboard,
  GitBranch,
  Layers,
  Users,
  LogOut,
  ChevronDown,
  UserCheck,
  Zap,
  Menu,
  X
} from 'lucide-react';

export function Sidebar() {
  const pathname = usePathname();
  const { user, organization, role, organizations, selectOrganization, switchIdentity, logout } = useAuth();
  const [showOrgDropdown, setShowOrgDropdown] = useState(false);
  const [showIdentityDropdown, setShowIdentityDropdown] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  if (!user || !organization) return null;

  // Predefined list of users to switch between for quick evaluation
  const identities = [
    { id: 'user-owner-a-id', name: 'Aatmja Chaturvedi (Owner)', org: 'Acme AI', role: 'owner' },
    { id: 'user-editor-a-id', name: 'Rahul Sharma (Editor)', org: 'Acme AI', role: 'editor' },
    { id: 'user-viewer-a-id', name: 'Priya Mehta (Viewer)', org: 'Acme AI', role: 'viewer' },
    { id: 'user-owner-b-id', name: 'Beta Owner (Owner)', org: 'Beta AI', role: 'owner' },
    { id: 'user-viewer-b-id', name: 'Beta Viewer (Viewer)', org: 'Beta AI', role: 'viewer' },
  ];

  const links = [
    { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
    { name: 'Workflows', href: '/workflows', icon: GitBranch },
    { name: 'Organization Settings', href: '/settings', icon: Users },
  ];

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0c0c12] border-r border-[#1f1f2e] text-zinc-300">
      {/* 1. Header: Org Selector */}
      <div className="relative border-b border-[#1f1f2e] px-4 py-4">
        <button
          onClick={() => setShowOrgDropdown(!showOrgDropdown)}
          className="flex items-center justify-between w-full p-2 rounded-lg bg-[#181824] hover:bg-[#212132] border border-[#1f1f2e] text-left transition-colors cursor-pointer"
        >
          <div className="flex flex-col">
            <span className="text-xs text-zinc-500 font-medium uppercase tracking-wider">Organization</span>
            <span className="text-sm font-semibold text-zinc-100 truncate">{organization.name}</span>
          </div>
          <ChevronDown className="w-4 h-4 text-zinc-400" />
        </button>

        {showOrgDropdown && (
          <div className="absolute left-4 right-4 mt-2 bg-[#181824] border border-[#1f1f2e] rounded-lg shadow-xl z-50 py-1">
            {organizations.map((org) => (
              <button
                key={org.id}
                onClick={async () => {
                  await selectOrganization(org.id);
                  setShowOrgDropdown(false);
                }}
                className={`w-full text-left px-4 py-2 text-sm hover:bg-[#212132] transition-colors cursor-pointer ${
                  org.id === organization.id ? 'text-indigo-400 font-medium' : 'text-zinc-300'
                }`}
              >
                {org.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 2. Quota Usage Overview (Linear style) */}
      <div className="px-6 py-4 border-b border-[#1f1f2e]">
        <div className="flex items-center justify-between text-xs mb-1.5">
          <span className="text-zinc-500 font-medium">Monthly Quota</span>
          <span className="text-zinc-300 font-semibold">{organization.quotaUsed} / {organization.quotaLimit} runs</span>
        </div>
        <div className="w-full bg-[#181824] rounded-full h-1.5 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              organization.quotaUsed >= organization.quotaLimit ? 'bg-red-500' : 'bg-indigo-500'
            }`}
            style={{ width: `${Math.min(100, (organization.quotaUsed / organization.quotaLimit) * 100)}%` }}
          />
        </div>
      </div>

      {/* 3. Navigation Links */}
      <nav className="flex-1 px-4 py-6 space-y-1.5">
        {links.map((link) => {
          const isActive = pathname.startsWith(link.href);
          return (
            <Link
              key={link.name}
              href={link.href}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${
                isActive
                  ? 'bg-indigo-600/10 text-indigo-400 border-l-2 border-indigo-500 pl-2.5'
                  : 'text-zinc-400 hover:bg-[#181824] hover:text-zinc-200'
              }`}
            >
              <link.icon className="w-4 h-4" />
              {link.name}
            </Link>
          );
        })}
      </nav>

      {/* 4. Quick Identity Switcher (Evaluator Helper Widget) */}
      <div className="relative px-4 py-3 border-t border-[#1f1f2e] bg-[#09090e]">
        <button
          onClick={() => setShowIdentityDropdown(!showIdentityDropdown)}
          className="flex items-center justify-between w-full px-2 py-1.5 rounded-lg border border-dashed border-indigo-500/30 bg-indigo-500/5 hover:bg-indigo-500/10 text-xs text-indigo-400 font-medium transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-1.5">
            <UserCheck className="w-3.5 h-3.5" />
            Switch Identity (Test)
          </span>
          <ChevronDown className="w-3 h-3" />
        </button>

        {showIdentityDropdown && (
          <div className="absolute left-4 right-4 bottom-14 bg-[#181824] border border-[#1f1f2e] rounded-lg shadow-2xl z-50 py-1 max-h-48 overflow-y-auto">
            <div className="px-3 py-1.5 text-[10px] text-zinc-500 font-bold uppercase tracking-wider border-b border-[#1f1f2e]">
              Acme AI (Org A)
            </div>
            {identities.filter(i => i.org === 'Acme AI').map((identity) => (
              <button
                key={identity.id}
                onClick={async () => {
                  await switchIdentity(identity.id);
                  setShowIdentityDropdown(false);
                }}
                className={`w-full text-left px-4 py-1.5 text-xs hover:bg-[#212132] transition-colors cursor-pointer ${
                  identity.id === user.id ? 'text-indigo-400 font-semibold bg-indigo-500/5' : 'text-zinc-300'
                }`}
              >
                {identity.name}
              </button>
            ))}

            <div className="px-3 py-1.5 text-[10px] text-zinc-500 font-bold uppercase tracking-wider border-t border-b border-[#1f1f2e]">
              Beta AI (Org B)
            </div>
            {identities.filter(i => i.org === 'Beta AI').map((identity) => (
              <button
                key={identity.id}
                onClick={async () => {
                  await switchIdentity(identity.id);
                  setShowIdentityDropdown(false);
                }}
                className={`w-full text-left px-4 py-1.5 text-xs hover:bg-[#212132] transition-colors cursor-pointer ${
                  identity.id === user.id ? 'text-indigo-400 font-semibold bg-indigo-500/5' : 'text-zinc-300'
                }`}
              >
                {identity.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 5. User Profile Footer */}
      <div className="p-4 border-t border-[#1f1f2e] bg-[#0a0a0f] flex items-center justify-between">
        <div className="flex items-center gap-3">
          <img
            src={user.avatarUrl}
            alt={user.name}
            className="w-8 h-8 rounded-full border border-indigo-500/20 object-cover"
          />
          <div className="flex flex-col min-w-0">
            <span className="text-xs font-semibold text-zinc-200 truncate">{user.name}</span>
            <span className="text-[10px] text-indigo-400 uppercase tracking-wider font-semibold">{role}</span>
          </div>
        </div>
        <button
          onClick={logout}
          title="Sign Out"
          className="p-1.5 rounded-lg text-zinc-400 hover:bg-[#181824] hover:text-zinc-200 transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar (hidden on mobile) */}
      <aside className="w-64 h-screen hidden md:block shrink-0">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer (visible only on mobile) */}
      <div className="md:hidden">
        <button
          onClick={() => setMobileOpen(true)}
          className="absolute top-4 left-4 p-2 rounded-lg bg-[#0c0c12] border border-[#1f1f2e] text-zinc-300"
        >
          <Menu className="w-5 h-5" />
        </button>

        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex">
            {/* Overlay */}
            <div
              className="fixed inset-0 bg-black/60 backdrop-blur-sm"
              onClick={() => setMobileOpen(false)}
            />
            {/* Drawer Content */}
            <div className="relative flex flex-col w-64 max-w-xs h-full bg-[#0c0c12] animate-slide-in">
              <button
                onClick={() => setMobileOpen(false)}
                className="absolute top-4 right-4 p-2 text-zinc-400 hover:text-zinc-200"
              >
                <X className="w-5 h-5" />
              </button>
              <div className="h-full pt-12">
                {sidebarContent}
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
