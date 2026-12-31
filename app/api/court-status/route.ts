import { NextRequest, NextResponse } from 'next/server';
import { getOfficialStatus } from '@/lib/officialStatusCache';
import { createRateLimiter } from '@/lib/rateLimit';
import { fetchTennisAvailability, getCachedTennisData } from '@/lib/seoulApi';
import { hasOfficialPage } from '@/lib/utils/courtStatus';

const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 20 });
const headers = { 'Cache-Control': 'no-store' };

/** 상세 화면에서 연 코트의 지금 상태. 확인할 수 없으면 status가 null이고, 화면은 서울시 자료를 그대로 쓴다. */
export async function GET(request: NextRequest) {
  if (!(await limiter(request)).success) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429, headers });
  }
  try {
    const svcId = request.nextUrl.searchParams.get('svcId');
    // 목록에 있는 코트만 읽는다. 아무 주소나 대신 읽어 주지 않는다.
    // 확인용 목록이라 오래돼도 되므로, 서울시 API가 느릴 때 기다리지 않도록 가진 목록부터 본다.
    const isAsked = (one: { SVCID: string }) => one.SVCID === svcId;
    const court = getCachedTennisData()?.data.find(isAsked) ?? (await fetchTennisAvailability()).find(isAsked);
    const official = court && hasOfficialPage(court) ? await getOfficialStatus(court.SVCID) : null;
    return NextResponse.json(official ?? { status: null }, { headers });
  } catch (error) {
    console.error('Court status error:', error);
    return NextResponse.json({ status: null }, { headers });
  }
}
