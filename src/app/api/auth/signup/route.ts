import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export async function POST(req: NextRequest) {
  try {
    const { email, name, orgName } = await req.json();

    if (!email || !name || !orgName) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const trimmedEmail = email.toLowerCase().trim();
    const userId = `user-${Buffer.from(trimmedEmail).toString('hex').slice(0, 10)}`;

    // Create the organization and user membership in a transaction
    const result = await prisma.$transaction(async (tx) => {
      // 1. Create Organization
      const org = await tx.organization.create({
        data: {
          name: orgName,
          quotaLimit: 100,
          quotaUsed: 0,
        }
      });

      // 2. Add member as Owner
      const member = await tx.orgMember.create({
        data: {
          orgId: org.id,
          userId: userId,
          role: 'owner',
        }
      });

      return { org, member };
    });

    const user = {
      id: userId,
      email: trimmedEmail,
      name,
      avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=facearea&facepad=2&w=256&h=256&q=80',
    };

    const session = {
      user,
      organization: result.org,
      role: 'owner',
      organizations: [result.org],
    };

    const response = NextResponse.json({ session });
    
    // Set cookie
    response.cookies.set('user_id', userId, {
      path: '/',
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      maxAge: 60 * 60 * 24 * 7,
    });

    return response;
  } catch (error: any) {
    console.error('Signup error:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
