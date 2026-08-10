import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export async function POST(req: NextRequest) {
  try {
    const { orgId, userId, role, email } = await req.json();

    if (!orgId || !userId || !role || !email) {
      return NextResponse.json({ error: 'Missing required parameters' }, { status: 400 });
    }

    // 1. Authenticate caller
    const callerIdCookie = req.cookies.get('user_id')?.value;
    const callerIdHeader = req.headers.get('X-Hasura-User-Id');
    const callerId = callerIdHeader || callerIdCookie;

    if (!callerId) {
      return NextResponse.json({ error: 'Unauthorized: Please log in' }, { status: 401 });
    }

    // 2. Check if caller is owner of the organization
    const callerMembership = await prisma.orgMember.findFirst({
      where: { orgId, userId: callerId }
    });

    if (!callerMembership || callerMembership.role !== 'owner') {
      return NextResponse.json({ error: 'Forbidden: Only Owners can manage team members' }, { status: 403 });
    }

    // 3. Check if user is already a member
    const existing = await prisma.orgMember.findUnique({
      where: {
        orgId_userId: { orgId, userId }
      }
    });

    if (existing) {
      return NextResponse.json({ error: 'User is already a member of this organization' }, { status: 400 });
    }

    // 4. Create membership in SQLite
    const newMember = await prisma.orgMember.create({
      data: {
        orgId,
        userId,
        role,
      }
    });

    return NextResponse.json({ success: true, member: newMember });
  } catch (error: any) {
    console.error('Invite member endpoint error:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
