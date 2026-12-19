// types/next-auth.d.ts — Module augmentation for NextAuth types
import 'next-auth';
import 'next-auth/jwt';

declare module 'next-auth' {
  interface User {
    id: string;
    email: string;
    name?: string;
    company?: string;
    isPro?: boolean;
  }

  interface Session {
    user: User & {
      id: string;
      email: string;
      name?: string;
      company?: string;
      isPro?: boolean;
    };
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    id: string;
    email: string;
    name?: string;
    company?: string;
    isPro?: boolean;
  }
}