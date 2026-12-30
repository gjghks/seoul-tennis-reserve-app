import { NextRequest, NextResponse } from 'next/server';
import { createRateLimiter, rateLimitResponse } from '@/lib/rateLimit';
import { dbFailure, requireOwner } from '@/lib/tournament/server';

const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 10 });

/** 공유 링크를 새로 만든다. 예전 링크는 바로 열리지 않는다. */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const limited = await limiter(request);
  if (!limited.success) return rateLimitResponse(limited);
  const owner = await requireOwner((await context.params).id);
  if (owner.response) return owner.response;
  const share_token = crypto.randomUUID();
  const { error } = await owner.supabase.from('tournaments').update({ share_token }).eq('id', owner.tournament.id);
  if (error) return dbFailure(error);
  return NextResponse.json({ share_token });
}
