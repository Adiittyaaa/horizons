import { NextResponse } from 'next/server';
import { getTeam, inviteTeamMember, removeTeamMember } from '@/lib/kv';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const revalidate = 0;

// GET team members for a workspace owner
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const email = searchParams.get('email');
  if (!email) return NextResponse.json({ error: 'Email required' }, { status: 400 });

  try {
    const team = await getTeam(email);
    return NextResponse.json(team);
  } catch (error) {
    console.error('[Team GET]', error);
    return NextResponse.json({ error: 'Failed to read team' }, { status: 500 });
  }
}

// POST invite a new member
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { ownerEmail, inviteEmail, inviteRole } = body;

    if (!ownerEmail || !inviteEmail) {
      return NextResponse.json({ error: 'Owner email and invite email required' }, { status: 400 });
    }

    if (!inviteEmail.includes('@')) {
      return NextResponse.json({ error: 'Invalid email address' }, { status: 400 });
    }

    const result = await inviteTeamMember(ownerEmail, inviteEmail, inviteRole || 'Viewer');

    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: result.error === 'Member already invited or exists' ? 409 : 400 });
    }

    return NextResponse.json({ success: true, member: result.member });
  } catch (error) {
    console.error('[Team POST]', error);
    return NextResponse.json({ error: 'Failed to invite member' }, { status: 500 });
  }
}

// DELETE remove a member
export async function DELETE(request: Request) {
  try {
    const body = await request.json();
    const { ownerEmail, memberEmail } = body;

    if (!ownerEmail || !memberEmail) {
      return NextResponse.json({ error: 'Owner email and member email required' }, { status: 400 });
    }

    const result = await removeTeamMember(ownerEmail, memberEmail);

    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: result.error === 'Member not found' ? 404 : 400 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[Team DELETE]', error);
    return NextResponse.json({ error: 'Failed to remove member' }, { status: 500 });
  }
}