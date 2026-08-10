'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import Link from 'next/link';
import { Lock, Mail, Loader2, ArrowRight } from 'lucide-react';

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;

    setLoading(true);
    setError(null);

    try {
      await login(email);
      router.push('/dashboard');
    } catch (err: any) {
      setError(err.message || 'Login failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickLogin = async (quickEmail: string) => {
    setLoading(true);
    setError(null);
    setEmail(quickEmail);
    try {
      await login(quickEmail);
      router.push('/dashboard');
    } catch (err: any) {
      setError(err.message || 'Login failed');
      setLoading(false);
    }
  };

  const seededUsers = [
    { name: 'Aatmja Chaturvedi (Acme AI Owner)', email: 'owner-a@acme.ai', role: 'Owner', org: 'Acme AI' },
    { name: 'Rahul Sharma (Acme AI Editor)', email: 'editor-a@acme.ai', role: 'Editor', org: 'Acme AI' },
    { name: 'Priya Mehta (Acme AI Viewer)', email: 'viewer-a@acme.ai', role: 'Viewer', org: 'Acme AI' },
    { name: 'Beta AI Owner (Beta AI Owner)', email: 'owner-b@beta.ai', role: 'Owner', org: 'Beta AI' },
    { name: 'Beta AI Viewer (Beta AI Viewer)', email: 'viewer-b@beta.ai', role: 'Viewer', org: 'Beta AI' },
  ];

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-[#050508] p-4 text-zinc-100">
      <div className="w-full max-w-md bg-[#0c0c12] border border-[#1f1f2e] rounded-xl shadow-2xl overflow-hidden p-8 space-y-6">
        
        {/* Header */}
        <div className="text-center space-y-2">
          <div className="inline-flex p-3 bg-indigo-500/10 rounded-lg text-indigo-400 mb-2 border border-indigo-500/20">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Sign in to workspace</h1>
          <p className="text-zinc-500 text-sm">Enter credentials or select a test account below.</p>
        </div>

        {/* Error notification */}
        {error && (
          <div className="p-3.5 bg-red-500/10 border border-red-500/30 rounded-lg text-xs text-red-400 font-medium">
            {error}
          </div>
        )}

        {/* Email form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="email" className="text-xs font-semibold text-zinc-400">Email Address</label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-zinc-500">
                <Mail className="w-4 h-4" />
              </span>
              <input
                id="email"
                type="email"
                required
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={loading}
                className="w-full pl-10 pr-4 py-2.5 bg-[#181824] border border-[#1f1f2e] focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded-lg text-sm transition-all outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || !email}
            className="w-full flex items-center justify-center gap-2 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:bg-indigo-600/50 text-white font-semibold rounded-lg text-sm transition-colors cursor-pointer"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <>
                Continue
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        <div className="text-center text-xs text-zinc-500">
          New team?{' '}
          <Link href="/signup" className="text-indigo-400 hover:underline font-semibold">
            Create an organization
          </Link>
        </div>

        {/* Divider */}
        <div className="relative my-4 flex items-center">
          <div className="flex-grow border-t border-[#1f1f2e]"></div>
          <span className="flex-shrink mx-4 text-[10px] text-zinc-600 uppercase font-bold tracking-wider">Evaluation Accounts</span>
          <div className="flex-grow border-t border-[#1f1f2e]"></div>
        </div>

        {/* Quick evaluation login buttons */}
        <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
          {seededUsers.map((su) => (
            <button
              key={su.email}
              type="button"
              disabled={loading}
              onClick={() => handleQuickLogin(su.email)}
              className="w-full flex flex-col items-start p-3 bg-[#181824] hover:bg-[#212132] border border-[#1f1f2e] hover:border-indigo-500/30 rounded-lg transition-all text-left cursor-pointer group"
            >
              <div className="flex justify-between items-center w-full">
                <span className="text-xs font-semibold text-zinc-200 group-hover:text-indigo-400 transition-colors">
                  {su.name}
                </span>
                <span className="text-[9px] bg-[#27273a] text-zinc-400 px-1.5 py-0.5 rounded uppercase font-semibold">
                  {su.role}
                </span>
              </div>
              <div className="text-[10px] text-zinc-500 mt-0.5">{su.email} ({su.org})</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
