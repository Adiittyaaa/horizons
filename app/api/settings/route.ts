import { NextResponse } from 'next/server';
import { getSettings, saveSettings } from '@/lib/kv';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const revalidate = 0;

// GET settings for a specific user email
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const email = searchParams.get('email');

  if (!email) {
    return NextResponse.json({ error: 'Email parameter is required' }, { status: 400 });
  }

  try {
    const userSettings = await getSettings(email);
    return NextResponse.json(userSettings);
  } catch (error) {
    console.error('[Settings GET] Error:', error);
    return NextResponse.json({ error: 'Failed to retrieve settings' }, { status: 500 });
  }
}

// POST update settings for a specific user email
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { email, name, company, openaiApiKey, webhookUrl, defaultUrl } = body;

    if (!email) {
      return NextResponse.json({ error: 'Email is required' }, { status: 400 });
    }

    const updated = await saveSettings(email, {
      name: name || '',
      company: company || '',
      openaiApiKey: openaiApiKey || '',
      webhookUrl: webhookUrl || '',
      defaultUrl: defaultUrl || '',
    });

    return NextResponse.json({ success: true, settings: updated });
  } catch (error) {
    console.error('[Settings POST] Error:', error);
    return NextResponse.json({ error: 'Failed to update settings' }, { status: 500 });
  }
}