const MAX_WIDTH = 1200;
const MAX_HEIGHT = 1200;
const QUALITY = 0.8;
const MAX_FILE_SIZE = 5 * 1024 * 1024;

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
    ['5MB가 넘어', tooBig],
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
    throw new Error('파일 크기가 5MB를 초과합니다.');
  }

  if (!file.type.startsWith('image/')) {
    throw new Error('이미지 파일만 업로드 가능합니다.');
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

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

    img.onerror = () => reject(new Error('이미지 로드 실패'));
    img.src = URL.createObjectURL(file);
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
