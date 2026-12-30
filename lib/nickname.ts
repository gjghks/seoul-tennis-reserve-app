import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * 글과 신청에 저장되어 다른 회원에게 보이는 이름은 닉네임뿐이다.
 * 닉네임이 없으면 소셜 계정 이름으로 대신하지 않고, 그대로 돌려줄 오류 응답을 준다.
 */
export async function requireNickname(
  supabase: SupabaseClient,
  userId: string
): Promise<{ nickname: string; response?: never } | { nickname?: never; response: NextResponse }> {
  const { data, error } = await supabase.from('users').select('nickname').eq('id', userId).maybeSingle();
  if (error) {
    console.error('Error reading nickname:', error.message);
    return { response: NextResponse.json({ error: '잠시 후 다시 시도해주세요.' }, { status: 500 }) };
  }
  if (!data?.nickname) {
    return {
      response: NextResponse.json(
        { error: '닉네임을 먼저 설정해주세요. 마이페이지에서 정할 수 있습니다.', code: 'nickname_required' },
        { status: 409 }
      ),
    };
  }
  return { nickname: data.nickname };
}
