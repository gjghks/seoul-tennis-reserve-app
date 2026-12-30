// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';

const deleted = vi.fn();
const sendNotification = vi.fn();
vi.mock('@/lib/supabaseServer', () => ({
  createServiceRoleClient: () => ({
    from: () => ({
      select: () => ({
        eq: async () => ({
          data: ['gone404', 'gone410', 'busy500', 'ok'].map((endpoint) => ({ endpoint, keys_p256dh: 'p', keys_auth: 'a' })),
          error: null,
        }),
      }),
      delete: () => ({
        in: async (_col: string, endpoints: string[]) => {
          deleted(endpoints);
          return { error: null };
        },
      }),
    }),
  }),
}));
vi.mock('@/lib/webPush', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/webPush')>()),
  getWebPush: () => ({ sendNotification }),
}));

beforeEach(() => vi.clearAllMocks());

it('drops only subscriptions the push service reports as gone (404 or 410)', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  sendNotification.mockImplementation(async ({ endpoint }: { endpoint: string }) => {
    const statusCode = Number(endpoint.match(/\d+/)?.[0]);
    if (statusCode) throw Object.assign(new Error('push failed'), { statusCode });
  });
  const { sendPushToUser } = await import('./pushNotification');
  await sendPushToUser('u1', { title: 't', body: 'b', url: '/' });
  expect(deleted).toHaveBeenCalledWith(['gone404', 'gone410']);
});
