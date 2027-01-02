const MAX_WIDTH = 1200;
const MAX_HEIGHT = 1200;
const QUALITY = 0.8;
/** 고를 수 있는 원본의 크기. 줄여서 올리므로 사진 보관함의 제한(6MB)보다 커도 된다. */
export const MAX_PHOTO_MB = 20;
const MAX_FILE_SIZE = MAX_PHOTO_MB * 1024 * 1024;

export interface CompressedImage {
  blob: Blob;
  width: number;
  height: number;
  originalSize: number;
  compressedSize: number;
}

/**
 * 고른 사진 중 올릴 수 있는 것만 남은 자리만큼 담는다.
 * 일부만 담아도 빠진 사진과 이유를 message로 알려준다. 모두 담았으면 null.
 */
export function pickImages(files: Iterable<File>, slots: number, maxImages: number): { accepted: File[]; message: string | null } {
  const accepted: File[] = [];
  const tooBig: string[] = [];
  const notImages: string[] = [];
  const noRoom: string[] = [];
  for (const file of files) {
    if (!file.type.startsWith('image/')) notImages.push(file.name);
    else if (file.size > MAX_FILE_SIZE) tooBig.push(file.name);
    else if (accepted.length >= slots) noRoom.push(file.name);
    else accepted.push(file);
  }
  const reasons: [string, string[]][] = [
    [`${MAX_PHOTO_MB}MB가 넘어`, tooBig],
    ['이미지 파일이 아니라', notImages],
    [`최대 ${maxImages}장까지라`, noRoom],
  ];
  const message = reasons
    .filter(([, names]) => names.length > 0)
    .map(([reason, names]) => `${reason} 넣지 못했습니다: ${names.join(', ')}`)
    .join('\n');
  return { accepted, message: message || null };
}

export async function compressImage(file: File): Promise<CompressedImage> {
  if (file.size > MAX_FILE_SIZE) {
    throw new Error(`파일 크기가 ${MAX_PHOTO_MB}MB를 초과합니다.`);
  }

  if (!file.type.startsWith('image/')) {
    throw new Error('이미지 파일만 업로드 가능합니다.');
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const source = URL.createObjectURL(file);

    img.onload = () => {
      let { width, height } = img;

      if (width > MAX_WIDTH || height > MAX_HEIGHT) {
        const ratio = Math.min(MAX_WIDTH / width, MAX_HEIGHT / height);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
      }

      canvas.width = width;
      canvas.height = height;

      if (!ctx) {
        reject(new Error('Canvas context 생성 실패'));
        return;
      }

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(source);

      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('이미지 압축 실패'));
            return;
          }

          resolve({
            blob,
            width,
            height,
            originalSize: file.size,
            compressedSize: blob.size,
          });
        },
        'image/webp',
        QUALITY
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(source);
      reject(new Error(`이 브라우저에서 열 수 없는 사진입니다: ${file.name}\n사진을 빼거나 JPG로 바꿔주세요.`));
    };
    img.src = source;
  });
}

export function generateImagePath(userId: string, fileName: string): string {
  const timestamp = Date.now();
  const sanitizedName = fileName.replace(/[^a-zA-Z0-9.]/g, '_');
  return `${userId}/${timestamp}-${sanitizedName}`;
}

export function getPublicUrl(bucketName: string, path: string, supabaseUrl: string): string {
  return `${supabaseUrl}/storage/v1/object/public/${bucketName}/${path}`;
}

const MAX_REVIEW_IMAGES = 3;
const MAX_FILE_NAME_LENGTH = 300;

/**
 * 후기에 붙일 사진 주소. 본인이 이 사이트에 올린 사진이 아니거나 3장이 넘으면 null.
 * DB의 reviews_images_own_uploads와 같은 규칙이다.
 */
export function ownReviewImages(images: unknown, userId: string): string[] | null {
  if (!Array.isArray(images) || images.length > MAX_REVIEW_IMAGES) return null;
  const folder = getPublicUrl('review-images', `${userId}/`, process.env.NEXT_PUBLIC_SUPABASE_URL ?? '');
  const isOwn = (url: unknown) => {
    if (typeof url !== 'string' || !url.startsWith(folder)) return false;
    const name = url.slice(folder.length);
    return name.length <= MAX_FILE_NAME_LENGTH && /^[0-9]+-[A-Za-z0-9._-]+$/.test(name);
  };
  return images.every(isOwn) ? images : null;
}
