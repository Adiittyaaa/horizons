'use client';

import React, { createContext, useContext } from 'react';
import { useSession, signIn, signOut } from 'next-auth/react';
import { useRouter } from 'next/navigation';

export type User = {
  id: string;
  email: string;
  isPro?: boolean;
  name?: string;
  company?: string;
} | null;

interface AuthContextType {
  user: User;
  isLoading: boolean;
  login: (email: string, password: string, opts?: { callbackUrl?: string }) => Promise<void>;
  logout: () => Promise<void>;
  upgradeToPro: () => Promise<void>;
  updateProfile: (patch: Partial<NonNullable<User>>) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { data: session, status } = useSession();
  const router = useRouter();

  const user = session?.user ?? null;
  const isLoading = status === 'loading';

  const login = async (email: string, password: string, opts?: { callbackUrl?: string }) => {
    const callbackUrl = opts?.callbackUrl || '/dashboard';
    const result = await signIn('credentials', {
      email,
      password,
      redirect: false,
      callbackUrl,
    });

    if (result?.error) {
      throw new Error(result.error === 'CredentialsSignin' ? 'Invalid email or password' : 'Sign in failed');
    }

    if (result?.ok) {
      router.push(callbackUrl);
      router.refresh();
    }
  };

  const logout = async () => {
    await signOut({ callbackUrl: '/' });
    router.push('/');
    router.refresh();
  };

  const upgradeToPro = async () => {
    if (user) {
      // Trigger session update to refresh isPro from server
      window.location.reload();
    }
  };

  const updateProfile = async (patch: Partial<NonNullable<User>>) => {
    if (user) {
      // Call API to update settings in KV, then refresh session
      await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: user.email, ...patch }),
      });
      window.location.reload();
    }
  };

  return (
    <AuthContext.Provider value={{ user, isLoading, login, logout, upgradeToPro, updateProfile }}>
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

// Demo shortcut: instant Pro login with known password
export async function loginAsDemo() {
  const { signIn } = await import('next-auth/react');
  await signIn('credentials', {
    email: 'demo@horizons.ai',
    password: 'demo123Secure!',
    redirect: false,
    callbackUrl: '/dashboard',
  });
}