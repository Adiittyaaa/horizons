// app/api/auth/[...nextauth]/route.ts — NextAuth.js App Router handler

import { handlers } from '@/lib/auth';

export const { GET, POST } = handlers;