'use client';

import { useEffect, useRef } from 'react';
import { useSWRConfig } from 'swr';
import { useAuth } from '@/contexts/AuthContext';
import { reloadPage } from '@/lib/signOutCleanup';

/**
 * 다른 탭에서 로그아웃하거나 로그인해도 이 탭에 이전 회원의 정보가 남지 않게 한다.
 * 같은 주소라도 회원마다 응답이 다르다(수락된 사람에게만 보이는 연락처 등).
 */
export default function ClearMemberData() {
  const { user, loading } = useAuth();
  const { mutate } = useSWRConfig();
  const userId = user?.id ?? null;
  const current = useRef<string | null | undefined>(undefined); // undefined: 아직 로그인을 확인하지 않음
  const lastMember = useRef<string | null>(null);

  useEffect(() => {
    if (loading || current.current === userId) return;
    const first = current.current === undefined;
    const otherMember = userId !== null && lastMember.current !== null && lastMember.current !== userId;
    current.current = userId;
    if (userId !== null) lastMember.current = userId;
    if (first) return;

    // 이전 회원이 입력하던 내용(연락처 등)은 화면이 들고 있어 새로 열어야 지워진다.
    // 같은 회원이 다시 로그인했을 때는 쓰던 글을 지우지 않도록 데이터만 다시 불러온다.
    if (otherMember) reloadPage();
    else void mutate(() => true, undefined).catch(() => {}); // 실패하면 각 화면이 직접 오류를 보여준다.
  }, [userId, loading, mutate]);

  return null;
}
