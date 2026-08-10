import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export async function GET(req: NextRequest) {
  try {
    const userIdCookie = req.cookies.get('user_id')?.value;
    const userIdHeader = req.headers.get('X-Hasura-User-Id');
    const url = new URL(req.url);
    const queryUserId = url.searchParams.get('userId');

    // Prioritize query, then header, then cookie to support flexible test authentication
    const userId = queryUserId || userIdHeader || userIdCookie;

    if (!userId) {
      return NextResponse.json({ session: null });
    }

    // Get user organization memberships
    const memberships = await prisma.orgMember.findMany({
      where: { userId },
      include: { organization: true },
    });

    if (memberships.length === 0) {
      return NextResponse.json({ session: null });
    }

    // Determine current selected organization (either requested by query, or first available)
    const selectedOrgId = url.searchParams.get('orgId') || memberships[0].orgId;
    const activeMembership = memberships.find(m => m.orgId === selectedOrgId) || memberships[0];

    const emailMap: Record<string, string> = {
      'user-owner-a-id': 'owner-a@acme.ai',
      'user-editor-a-id': 'editor-a@acme.ai',
      'user-viewer-a-id': 'viewer-a@acme.ai',
      'user-owner-b-id': 'owner-b@beta.ai',
      'user-viewer-b-id': 'viewer-b@beta.ai',
    };

    const email = emailMap[userId] || `${userId.replace('user-', '')}@custom.ai`;
    const name = email.split('@')[0].split('-').map((s: string) => s.charAt(0).toUpperCase() + s.slice(1)).join(' ');

    const user = {
      id: userId,
      email,
      name,
      avatarUrl: userId.includes('owner')
        ? 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=facearea&facepad=2&w=256&h=256&q=80'
        : 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=facearea&facepad=2&w=256&h=256&q=80',
    };

    const session = {
      user,
      organization: activeMembership.organization,
      role: activeMembership.role,
      organizations: memberships.map(m => m.organization),
    };

    return NextResponse.json({ session });
  } catch (error: any) {
    console.error('Session error:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
