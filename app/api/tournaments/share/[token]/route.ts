import { NextRequest, NextResponse } from 'next/server';
import { fail, getSharedTournament, NOT_FOUND } from '@/lib/tournament/server';

/** 공유 링크를 받은 사람이 보는 대회. 로그인 없이 읽기만 한다. */
export async function GET(_request: NextRequest, context: { params: Promise<{ token: string }> }) {
  try {
    const shared = await getSharedTournament((await context.params).token);
    if (!shared) return fail(NOT_FOUND, 404);
    return NextResponse.json(shared, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('[tournaments] shared load failed:', (error as Error).message);
    return fail('대회를 불러오지 못했습니다.', 500);
  }
}
