import { NextResponse } from 'next/server';
import { computePopularCourts } from '@/lib/popularCourts';
import { createServiceRoleClient } from '@/lib/supabaseServer';
import { verifyCronSecret } from '@/lib/cronAuth';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function GET(request: Request) {
  if (!verifyCronSecret(request.headers.get('authorization'))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const courts = await computePopularCourts();
    const updatedAt = new Date().toISOString();
    const supabase = createServiceRoleClient();

    const { error } = await supabase.from('popular_courts_cache').upsert(
      {
        id: 1,
        data: courts,
        updated_at: updatedAt,
      },
      { onConflict: 'id' }
    );

    if (error) {
      console.error('Failed to update popular courts cache:', error);
      return NextResponse.json({ error: 'DB write failed' }, { status: 500 });
    }

    // Requesting an expired sitemap makes Next.js regenerate it. Best effort.
    await fetch(`http://127.0.0.1:${process.env.PORT ?? 3000}/sitemap.xml`, { signal: AbortSignal.timeout(5000) })
      .catch((err) => console.warn('Sitemap refresh request failed:', err));

    return NextResponse.json({ ok: true, courts: courts.length, updatedAt });
  } catch (error) {
    console.error('Popular courts cron error:', error);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
