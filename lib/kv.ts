// lib/kv.ts — Vercel KV persistence layer with in-memory fallback
// Replaces ephemeral JSON files with durable serverless storage

import { kv } from '@vercel/kv';
import type { ScanReport } from '@/types';
import crypto from 'crypto';

// In-memory fallback for when Vercel KV is not configured (local dev, preview deploys)
const memoryStore = new Map<string, string>();

function isKvConfigured(): boolean {
  return !!(process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN);
}

async function kvGet(key: string): Promise<string | null> {
  if (isKvConfigured()) {
    return (await kv.get(key)) as string | null;
  }
  return memoryStore.get(key) ?? null;
}

async function kvSet(key: string, value: string): Promise<void> {
  if (isKvConfigured()) {
    await kv.set(key, value);
  } else {
    memoryStore.set(key, value);
  }
}

// Key prefixes for namespacing
const PREFIXES = {
  scan: 'scan:',
  settings: 'settings:',
  team: 'team:',
  integrations: 'integrations:',
} as const;

// --- Scans ---
export async function saveScan(report: ScanReport): Promise<void> {
  await kvSet(`${PREFIXES.scan}${report.id}`, JSON.stringify(report));
}

export async function getScan(id: string): Promise<ScanReport | null> {
  const data = await kvGet(`${PREFIXES.scan}${id}`);
  return data ? JSON.parse(data) : null;
}

export async function markScanAsPaid(id: string): Promise<void> {
  const existing = await getScan(id);
  if (existing) {
    existing.isPaid = true;
    await saveScan(existing);
  }
}

// --- Settings (per user email) ---
export interface UserSettings {
  name: string;
  company: string;
  openaiApiKey: string;
  webhookUrl: string;
  defaultUrl: string;
  isPro?: boolean;
  stripeCustomerId?: string;
  stripeSubscriptionId?: string | null;
  upgradedAt?: string;
  passwordHash?: string;
}

export async function getSettings(email: string): Promise<UserSettings> {
  const data = await kvGet(`${PREFIXES.settings}${email}`);
  return data ? JSON.parse(data) : {
    name: '',
    company: '',
    openaiApiKey: '',
    webhookUrl: '',
    defaultUrl: '',
  };
}

export async function saveSettings(email: string, settings: Partial<UserSettings>): Promise<UserSettings> {
  const current = await getSettings(email);
  const updated = { ...current, ...settings };
  await kvSet(`${PREFIXES.settings}${email}`, JSON.stringify(updated));
  return updated;
}

// --- Team (per owner email) ---
export interface TeamMember {
  email: string;
  role: string;
  status: string;
  invitedAt: string;
  avatar: string;
}

export interface TeamData {
  members: TeamMember[];
}

export async function getTeam(ownerEmail: string): Promise<TeamData> {
  const data = await kvGet(`${PREFIXES.team}${ownerEmail}`);
  return data ? JSON.parse(data) : { members: [] };
}

export async function inviteTeamMember(
  ownerEmail: string,
  inviteEmail: string,
  inviteRole: string = 'Viewer'
): Promise<{ success: boolean; member?: TeamMember; error?: string }> {
  const team = await getTeam(ownerEmail);

  if (!inviteEmail.includes('@')) {
    return { success: false, error: 'Invalid email address' };
  }

  const existing = team.members.find(m => m.email === inviteEmail);
  if (existing) {
    return { success: false, error: 'Member already invited or exists' };
  }

  const newMember: TeamMember = {
    email: inviteEmail,
    role: inviteRole,
    status: 'Invited',
    invitedAt: new Date().toISOString(),
    avatar: inviteEmail.slice(0, 2).toUpperCase(),
  };

  team.members.push(newMember);
  await kvSet(`${PREFIXES.team}${ownerEmail}`, JSON.stringify(team));
  return { success: true, member: newMember };
}

export async function removeTeamMember(
  ownerEmail: string,
  memberEmail: string
): Promise<{ success: boolean; error?: string }> {
  const team = await getTeam(ownerEmail);

  const initialLength = team.members.length;
  team.members = team.members.filter(m => m.email !== memberEmail);

  if (team.members.length === initialLength) {
    return { success: false, error: 'Member not found' };
  }

  await kvSet(`${PREFIXES.team}${ownerEmail}`, JSON.stringify(team));
  return { success: true };
}

// --- Integrations (per user email) ---
export interface IntegrationConfig {
  connected: boolean;
  connectedAt: string | null;
  lastSync: string;
}

export interface IntegrationsData {
  apiKey: string;
  [key: string]: IntegrationConfig | string | any;
}

export async function getIntegrations(email: string): Promise<IntegrationsData> {
  const data = await kvGet(`${PREFIXES.integrations}${email}`);
  if (!data) {
    const newKey = `hz_live_${crypto.randomBytes(16).toString('hex')}`;
    const initial: IntegrationsData = { apiKey: newKey };
    await kvSet(`${PREFIXES.integrations}${email}`, JSON.stringify(initial));
    return initial;
  }
  return JSON.parse(data);
}

export async function saveIntegrations(email: string, data: Partial<IntegrationsData>): Promise<IntegrationsData> {
  const current = await getIntegrations(email);
  const updated = { ...current, ...data };
  await kvSet(`${PREFIXES.integrations}${email}`, JSON.stringify(updated));
  return updated;
}

export async function regenerateApiKey(email: string): Promise<string> {
  const newKey = `hz_live_${crypto.randomBytes(16).toString('hex')}`;
  await saveIntegrations(email, { apiKey: newKey });
  return newKey;
}

export async function toggleIntegration(
  email: string,
  integrationName: string,
  connected: boolean
): Promise<IntegrationsData> {
  const current = await getIntegrations(email);
  current[integrationName] = {
    connected,
    connectedAt: connected ? new Date().toISOString() : null,
    lastSync: connected ? 'Just now' : 'Never',
  };
  return saveIntegrations(email, current);
}

export interface WebhookTestResult {
  url: string;
  lastTested: string;
  status: 'success' | 'failed';
  statusCode: number;
  statusText: string;
  responseTimeMs: number;
  errorMessage: string | null;
  isSimulated: boolean;
  signature: string;
  payload: any;
}

export async function saveWebhookTest(
  email: string,
  result: WebhookTestResult
): Promise<IntegrationsData> {
  const current = await getIntegrations(email);
  current.__webhookTest = result;
  return saveIntegrations(email, current);
}