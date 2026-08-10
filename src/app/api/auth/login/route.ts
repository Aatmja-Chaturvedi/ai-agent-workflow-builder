import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export async function POST(req: NextRequest) {
  try {
    const { email, password } = await req.json();

    // Map seeded emails for easy login
    const emailMap: Record<string, string> = {
      'owner-a@acme.ai': 'user-owner-a-id',
      'editor-a@acme.ai': 'user-editor-a-id',
      'viewer-a@acme.ai': 'user-viewer-a-id',
      'owner-b@beta.ai': 'user-owner-b-id',
      'viewer-b@beta.ai': 'user-viewer-b-id',
    };

    let userId = emailMap[email.toLowerCase().trim()];

    // If not in seed map, search if user exists by matching user_id in org_members
    // (In a full auth system we would have a users table, but here we can query org_members or auto-generate)
    if (!userId) {
      // Find user in database by querying members
      // Let's create a simulated user id based on email hash or create a new user
      userId = `user-${Buffer.from(email).toString('hex').slice(0, 10)}`;
    }

    // Get user details and their organization memberships
    const memberships = await prisma.orgMember.findMany({
      where: { userId },
      include: { organization: true },
    });

    if (memberships.length === 0) {
      // Auto-assign new users to Acme AI as viewer for convenience, or return error
      // Let's return error if they are not in seed data, or auto-assign if they sign up.
      // For login, if they are not found, we reject.
      return NextResponse.json({ error: 'User not found. Please sign up first.' }, { status: 404 });
    }

    const defaultMembership = memberships[0];

    // Build the user session object
    const user = {
      id: userId,
      email,
      name: email.split('@')[0].split('-').map((s: string) => s.charAt(0).toUpperCase() + s.slice(1)).join(' '),
      avatarUrl: userId.includes('owner-a') || userId.includes('owner-b')
        ? 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=facearea&facepad=2&w=256&h=256&q=80'
        : 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=facearea&facepad=2&w=256&h=256&q=80',
    };

    const session = {
      user,
      organization: defaultMembership.organization,
      role: defaultMembership.role,
      organizations: memberships.map(m => m.organization),
    };

    const response = NextResponse.json({ session });
    
    // Set a secure cookie containing user id
    response.cookies.set('user_id', userId, {
      path: '/',
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      maxAge: 60 * 60 * 24 * 7, // 1 week
    });

    return response;
  } catch (error: any) {
    console.error('Login error:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
