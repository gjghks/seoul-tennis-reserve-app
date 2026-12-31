import { NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabaseServer';
import { verifyCronSecret } from '@/lib/cronAuth';
import { describeErrorSafely, sweepOrphanedUserStorage } from '@/lib/account/deleteAccount';
import { sweepUnreferencedPostImages } from '@/lib/storage/postImages';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;
/**
 * Time the unreferenced-image sweep may spend listing storage folders (one
 * list call per user folder), counted from the start of the request. Leaves
 * the rest of maxDuration for reading references and deleting.
 */
const IMAGE_SWEEP_LISTING_BUDGET_MS = 18_000;

export async function GET(request: Request) {
  if (!verifyCronSecret(request.headers.get('authorization'))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const startedAt = Date.now();
  try {
    const supabase = createServiceRoleClient();

    const now = new Date();
    const ninetyDaysAgo = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();

    // 한 단계가 실패해도 나머지는 진행하고, 실패는 500으로 알린다. deploy/check-health.sh가 이 결과로 멈춘 것을 찾는다.
    const failed: string[] = [];
    const step = async <T>(name: string, work: () => Promise<T>): Promise<T | null> => {
      try {
        return await work();
      } catch (err) {
        console.error(`Cleanup step failed (${name}): ${describeErrorSafely(err)}`);
        failed.push(name);
        return null;
      }
    };

    // push_subscriptions는 기간으로 지우지 않는다. 만료된 구독은 발송 때 404/410 응답을 받으면 지운다.
    const [deletedSnapshots, deletedCacheEntries, [orphanStorage, unreferencedImages]] = await Promise.all([
      step('snapshots', async () => {
        const { data, error } = await supabase
          .from('reservation_snapshots').delete().lt('snapshot_at', ninetyDaysAgo).select('id');
        if (error) throw error;
        return data?.length ?? 0;
      }),
      step('cache', async () => {
        const { data, error } = await supabase
          .from('court_status_cache').delete().lt('updated_at', sevenDaysAgo).select('svc_id');
        if (error) throw error;
        return data?.length ?? 0;
      }),
      // Storage sweeps run one after the other (same buckets):
      //  1. folders of deleted accounts — uploads by a deleted account's
      //     still-valid access token after 회원 탈퇴 (lib/account/deleteAccount.ts);
      //  2. post images no review/record references any more and older than
      //     24h — leftovers of failed immediate deletes, posts deleted outside
      //     the API, uploads whose post was never saved (lib/storage/postImages.ts).
      (async () => [
        await step('orphanStorage', () => sweepOrphanedUserStorage(supabase)),
        await step('unreferencedImages', () =>
          sweepUnreferencedPostImages(supabase, { deadline: startedAt + IMAGE_SWEEP_LISTING_BUDGET_MS })),
      ] as const)(),
    ]);

    return NextResponse.json({
      ok: failed.length === 0,
      ...(failed.length > 0 && { failed }),
      deletedSnapshots,
      deletedCacheEntries,
      orphanStorage,
      unreferencedImages,
    }, { status: failed.length === 0 ? 200 : 500 });
  } catch (error) {
    console.error('Cleanup cron error:', error);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
