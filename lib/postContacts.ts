import type { SupabaseClient } from '@supabase/supabase-js';
import type { ContactType } from '@/lib/constants/transfers';

// Contacts live in their own tables because court_transfers / match_posts are readable by anyone.
// RLS on these tables allows only the post owner and a user the owner accepted, so always pass the
// caller's session client here, never the service role client.
const CONTACT_TABLES = {
  transfer: { table: 'transfer_contacts', key: 'transfer_id' },
  match: { table: 'match_post_contacts', key: 'post_id' },
} as const;

export type ContactKind = keyof typeof CONTACT_TABLES;

export interface PostContact {
  contact_type: ContactType;
  contact_info: string;
}

export const CONTACT_MAX_LENGTH = 100;

export type ParsedContact =
  | { action: 'keep' }
  | { action: 'clear' }
  | { action: 'save'; contact: PostContact }
  | { action: 'invalid'; error: string };

/**
 * null / undefined keep the stored contact: the status buttons send the whole post back, and a page
 * loaded without the contact must not erase it. An empty string clears it.
 */
export function parseContact(body: { contact_type?: unknown; contact_info?: unknown }): ParsedContact {
  const { contact_type: type, contact_info: info } = body;
  if (info === undefined || info === null) return { action: 'keep' };
  if (typeof info !== 'string') return { action: 'invalid', error: '올바르지 않은 연락처입니다.' };

  const value = info.trim();
  if (!value) return { action: 'clear' };
  if (value.length > CONTACT_MAX_LENGTH) {
    return { action: 'invalid', error: `연락처는 ${CONTACT_MAX_LENGTH}자 이하로 작성해주세요.` };
  }
  if (type !== undefined && type !== null && type !== '' && type !== 'kakao' && type !== 'phone') {
    return { action: 'invalid', error: '올바르지 않은 연락처 유형입니다.' };
  }
  return { action: 'save', contact: { contact_type: type === 'phone' ? 'phone' : 'kakao', contact_info: value } };
}

/** Returns null when there is no contact or RLS hides it from this user. Throws on a query error. */
export async function readContact(
  supabase: SupabaseClient,
  kind: ContactKind,
  postId: string
): Promise<PostContact | null> {
  const { table, key } = CONTACT_TABLES[kind];
  const { data, error } = await supabase
    .from(table)
    .select('contact_type, contact_info')
    .eq(key, postId)
    .maybeSingle();
  if (error) throw error;
  return data as PostContact | null;
}

/** Applies a parsed contact change. Throws on a query error. */
export async function writeContact(
  supabase: SupabaseClient,
  kind: ContactKind,
  postId: string,
  parsed: ParsedContact
): Promise<void> {
  const { table, key } = CONTACT_TABLES[kind];
  if (parsed.action === 'save') {
    const { error } = await supabase.from(table).upsert({ [key]: postId, ...parsed.contact }, { onConflict: key });
    if (error) throw error;
  } else if (parsed.action === 'clear') {
    const { error } = await supabase.from(table).delete().eq(key, postId);
    if (error) throw error;
  }
}
