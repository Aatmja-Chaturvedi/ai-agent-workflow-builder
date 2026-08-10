'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';

export interface User {
  id: string;
  email: string;
  name: string;
  avatarUrl: string;
}

export interface Organization {
  id: string;
  name: string;
  quotaLimit: number;
  quotaUsed: number;
}

export interface Session {
  user: User;
  organization: Organization;
  role: 'owner' | 'editor' | 'viewer';
  organizations: Organization[];
}

interface AuthContextType {
  user: User | null;
  organization: Organization | null;
  role: 'owner' | 'editor' | 'viewer' | null;
  organizations: Organization[];
  loading: boolean;
  error: string | null;
  login: (email: string) => Promise<void>;
  signup: (email: string, name: string, orgName: string) => Promise<void>;
  logout: () => Promise<void>;
  selectOrganization: (orgId: string) => Promise<void>;
  switchIdentity: (userId: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchSession = async (orgId?: string, forceUserId?: string) => {
    try {
      let url = `/api/auth/session`;
      const params = new URLSearchParams();
      if (orgId) params.append('orgId', orgId);
      if (forceUserId) params.append('userId', forceUserId);
      if (params.toString()) url += `?${params.toString()}`;

      const res = await fetch(url);
      const data = await res.json();
      if (data.session) {
        setSession(data.session);
      } else {
        setSession(null);
      }
    } catch (err: any) {
      console.error('Failed to load session:', err);
      setError(err.message || 'Failed to load session');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSession();
  }, []);

  const login = async (email: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Login failed');
      setSession(data.session);
    } catch (err: any) {
      setError(err.message);
      setLoading(false);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const signup = async (email: string, name: string, orgName: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, name, orgName }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Signup failed');
      setSession(data.session);
    } catch (err: any) {
      setError(err.message);
      setLoading(false);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const logout = async () => {
    setLoading(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      setSession(null);
    } catch (err) {
      console.error('Logout failed:', err);
    } finally {
      setLoading(false);
    }
  };

  const selectOrganization = async (orgId: string) => {
    setLoading(true);
    await fetchSession(orgId, session?.user.id);
  };

  const switchIdentity = async (userId: string) => {
    setLoading(true);
    await fetchSession(undefined, userId);
  };

  return (
    <AuthContext.Provider
      value={{
        user: session?.user || null,
        organization: session?.organization || null,
        role: session?.role || null,
        organizations: session?.organizations || [],
        loading,
        error,
        login,
        signup,
        logout,
        selectOrganization,
        switchIdentity,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
