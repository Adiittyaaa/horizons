// lib/auth.ts — NextAuth v5 (beta) configuration
// Provides email/password credentials + session with isPro flag

import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import { getSettings, saveSettings } from '@/lib/kv';
import { compare, hash } from 'bcryptjs';

// Demo user credentials - in production, use a secure random password and store hash
const DEMO_EMAIL = 'demo@horizons.ai';
const DEMO_PASSWORD_HASH = '$2a$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewdBPj/RK.PZvO.S'; // "demo123Secure!"

function validatePassword(password: string): { valid: boolean; error?: string } {
  if (password.length < 8) {
    return { valid: false, error: 'Password must be at least 8 characters' };
  }
  if (!/[A-Z]/.test(password)) {
    return { valid: false, error: 'Password must contain at least one uppercase letter' };
  }
  if (!/[a-z]/.test(password)) {
    return { valid: false, error: 'Password must contain at least one lowercase letter' };
  }
  if (!/[0-9]/.test(password)) {
    return { valid: false, error: 'Password must contain at least one number' };
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return { valid: false, error: 'Password must contain at least one special character' };
  }
  return { valid: true };
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  pages: {
    signIn: '/login',
    error: '/login',
  },
  session: {
    strategy: 'jwt',
    maxAge: 30 * 24 * 60 * 60, // 30 days
  },
  providers: [
    Credentials({
      name: 'Email & Password',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          return null;
        }

        const email = credentials.email as string;
        const password = credentials.password as string;

        // Special handling for demo user
        if (email === DEMO_EMAIL) {
          const isValid = await compare(password, DEMO_PASSWORD_HASH);
          if (!isValid) {
            return null;
          }
          return {
            id: email,
            email,
            name: 'Demo User',
            company: 'Horizons Demo',
            isPro: true,
          };
        }

        // Get user settings from KV
        const settings = await getSettings(email);

        // If no password hash exists, this is a new user (first signup)
        // Require password validation for new accounts
        if (!settings.passwordHash) {
          const pwCheck = validatePassword(password);
          if (!pwCheck.valid) {
            throw new Error(pwCheck.error || 'Invalid password');
          }

          // First time - hash and store the password
          const passwordHash = await hash(password, 12);
          await saveSettings(email, { ...settings, passwordHash });

          return {
            id: email,
            email,
            name: settings.name,
            company: settings.company,
            isPro: settings.isPro === true,
          };
        }

        // Verify password for existing users
        const isValid = await compare(password, settings.passwordHash);
        if (!isValid) {
          return null;
        }

        return {
          id: email,
          email,
          name: settings.name,
          company: settings.company,
          isPro: settings.isPro === true,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.email = user.email;
        token.name = user.name;
        token.company = user.company;
        token.isPro = user.isPro;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
        session.user.email = token.email as string;
        session.user.name = token.name as string;
        session.user.company = token.company as string;
        session.user.isPro = token.isPro as boolean;
      }
      return session;
    },
  },
  secret: process.env.NEXTAUTH_SECRET,
});

export async function upgradeUserToPro(email: string) {
  const settings = await getSettings(email);
  await saveSettings(email, { ...settings, isPro: true });
}