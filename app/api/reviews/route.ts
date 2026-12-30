import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient, createAnonSupabaseClient } from '@/lib/supabaseServer';
import { createRateLimiter } from '@/lib/rateLimit';
import { sanitizeText, validateTextLength, sanitizeImageUrls } from '@/lib/utils/sanitize';
import { ownedImagePaths, removeDroppedPostImages, removePostImages } from '@/lib/storage/postImages';

const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 10 });

export interface Review {
  id: string;
  user_id: string;
  court_id: string;
  court_name: string;
  district: string;
  place_name: string | null;
  rating: number;
  content: string;
  images: string[];
  created_at: string;
  updated_at: string;
  user_email?: string;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const courtId = searchParams.get('court_id');
  const district = searchParams.get('district');
  const placeName = searchParams.get('place_name');

  const supabase = createAnonSupabaseClient();

  let query = supabase
    .from('reviews')
    .select('*')
    .order('created_at', { ascending: false });

  if (district && placeName) {
    query = query.eq('district', district).eq('place_name', placeName);
  } else if (courtId) {
    query = query.eq('court_id', courtId);
  }

  const { data, error } = await query.limit(50);

  if (error) {
    console.error('Error fetching reviews:', error);
    return NextResponse.json(
      { error: '후기를 불러오는데 실패했습니다.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ reviews: data || [] });
}

export async function POST(request: NextRequest) {
  const rateLimitResult = await limiter(request);
  if (!rateLimitResult.success) {
    return NextResponse.json(
      { error: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.' },
      {
        status: 429,
        headers: {
          'Retry-After': String(Math.ceil((rateLimitResult.resetTime - Date.now()) / 1000)),
        },
      }
    );
  }

  const supabase = await createServerSupabaseClient();

  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: '로그인이 필요합니다.' },
      { status: 401 }
    );
  }

  try {
    const body = await request.json();
    const { court_id, court_name, district, rating, images } = body;

    const sanitizedContent = sanitizeText(body.content);
    const sanitizedCourtName = sanitizeText(court_name);
    const sanitizedDistrict = sanitizeText(district);
    const placeName = typeof body.place_name === 'string' ? body.place_name.trim() : '';

    if (!court_id || !sanitizedCourtName || !sanitizedDistrict || !placeName || !rating || !sanitizedContent) {
      return NextResponse.json(
        { error: '필수 정보가 누락되었습니다.' },
        { status: 400 }
      );
    }

    if (typeof rating !== 'number' || rating < 1 || rating > 5) {
      return NextResponse.json(
        { error: '평점은 1~5 사이여야 합니다.' },
        { status: 400 }
      );
    }

    if (!validateTextLength(sanitizedContent, 10, 500)) {
      return NextResponse.json(
        { error: '후기는 10자 이상 500자 이하로 작성해주세요.' },
        { status: 400 }
      );
    }

    const supabaseHost = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co').hostname;
    const imageUrls = sanitizeImageUrls(images, 3, [supabaseHost]) ?? [];

    const { data, error } = await supabase
      .from('reviews')
      .insert([{
        user_id: user.id,
        court_id,
        court_name: sanitizedCourtName,
        district: sanitizedDistrict,
        place_name: placeName,
        rating,
        content: sanitizedContent,
        images: imageUrls,
      }])
      .select()
      .single();

    if (error) {
      if (error.code === '23505') {
        return NextResponse.json(
          { error: '이미 이 테니스장에 후기를 작성하셨습니다.' },
          { status: 409 }
        );
      }
      console.error('Error adding review:', error);
      return NextResponse.json(
        { error: '후기 작성에 실패했습니다.' },
        { status: 500 }
      );
    }

    return NextResponse.json({ review: data }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: '잘못된 요청입니다.' },
      { status: 400 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const rateLimitResult = await limiter(request);
  if (!rateLimitResult.success) {
    return NextResponse.json(
      { error: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.' },
      {
        status: 429,
        headers: {
          'Retry-After': String(Math.ceil((rateLimitResult.resetTime - Date.now()) / 1000)),
        },
      }
    );
  }

  const supabase = await createServerSupabaseClient();

  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: '로그인이 필요합니다.' },
      { status: 401 }
    );
  }

  const { searchParams } = new URL(request.url);
  const reviewId = searchParams.get('id');

  if (!reviewId) {
    return NextResponse.json(
      { error: '후기 ID가 필요합니다.' },
      { status: 400 }
    );
  }

  // RETURNING the deleted row gives us its images atomically.
  const { data: deleted, error } = await supabase
    .from('reviews')
    .delete()
    .eq('id', reviewId)
    .eq('user_id', user.id)
    .select('images');

  if (error) {
    console.error('Error deleting review:', error);
    return NextResponse.json(
      { error: '후기 삭제에 실패했습니다.' },
      { status: 500 }
    );
  }

  // Attached images go with the post (privacy policy). Best-effort: the row is
  // already gone; leftovers are swept by /api/cron/cleanup.
  const paths = (deleted ?? []).flatMap((row: { images?: unknown }) =>
    ownedImagePaths(Array.isArray(row.images) ? row.images : [], 'review-images', user.id)
  );
  await removePostImages(supabase, 'review-images', user.id, paths);

  return NextResponse.json({ success: true });
}

export async function PUT(request: NextRequest) {
  const rateLimitResult = await limiter(request);
  if (!rateLimitResult.success) {
    return NextResponse.json(
      { error: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.' },
      {
        status: 429,
        headers: {
          'Retry-After': String(Math.ceil((rateLimitResult.resetTime - Date.now()) / 1000)),
        },
      }
    );
  }

  const supabase = await createServerSupabaseClient();

  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: '로그인이 필요합니다.' },
      { status: 401 }
    );
  }

  try {
    const body = await request.json();
    const { id, rating, images } = body;

    const sanitizedContent = sanitizeText(body.content);

    if (!id || !rating || !sanitizedContent) {
      return NextResponse.json(
        { error: '필수 정보가 누락되었습니다.' },
        { status: 400 }
      );
    }

    if (rating < 1 || rating > 5) {
      return NextResponse.json(
        { error: '평점은 1~5 사이여야 합니다.' },
        { status: 400 }
      );
    }

    if (!validateTextLength(sanitizedContent, 10, 500)) {
      return NextResponse.json(
        { error: '후기는 10자 이상 500자 이하로 작성해주세요.' },
        { status: 400 }
      );
    }

    // `images` omitted → the stored images stay as they are. Present but
    // invalid → 400: falling back to [] would wipe the post's images, and
    // dropped images are now deleted from storage for good.
    let imageUrls: string[] | undefined;
    if (images !== undefined) {
      const supabaseHost = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co').hostname;
      const sanitized = sanitizeImageUrls(images, 3, [supabaseHost]);
      if (!sanitized) {
        return NextResponse.json(
          { error: '이미지 정보가 올바르지 않습니다.' },
          { status: 400 }
        );
      }
      imageUrls = sanitized;
    }

    // Images before the edit, to remove the ones the edit drops.
    let previous: { images: unknown } | null = null;
    if (imageUrls !== undefined) {
      const { data: prev, error: previousError } = await supabase
        .from('reviews')
        .select('images')
        .eq('id', id)
        .eq('user_id', user.id)
        .maybeSingle();
      if (previousError) {
        // Not fatal: without the old list we just skip the cleanup (cron sweeps it).
        console.warn('Error reading review images before update:', previousError.code ?? previousError.message);
      }
      previous = prev;
    }

    const { data, error } = await supabase
      .from('reviews')
      .update({
        rating,
        content: sanitizedContent,
        ...(imageUrls !== undefined && { images: imageUrls }),
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('user_id', user.id)
      .select()
      .single();

    if (error) {
      console.error('Error updating review:', error);
      return NextResponse.json(
        { error: '후기 수정에 실패했습니다.' },
        { status: 500 }
      );
    }

    if (previous && Array.isArray(previous.images)) {
      await removeDroppedPostImages(supabase, 'reviews', id, user.id, previous.images, data?.images);
    }

    return NextResponse.json({ review: data });
  } catch {
    return NextResponse.json(
      { error: '잘못된 요청입니다.' },
      { status: 400 }
    );
  }
}
