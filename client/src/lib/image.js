// =====================================================
//  메뉴 사진 준비: 고른 사진을 브라우저에서 바로
//  가운데 기준 정사각형으로 자르고 480x480 JPEG로 줄임 (보통 50~100KB)
//  → 휴대폰으로 찍은 큰 사진도 빠르게 올라가고, 모든 메뉴 사진 크기가 똑같아짐
// =====================================================
const SIZE = 480;
const MAX_FILE_BYTES = 20 * 1024 * 1024;

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('사진을 열 수 없어요. JPG나 PNG 사진을 골라 주세요.'));
    };
    img.src = url;
  });
}

export async function fileToMenuImage(file) {
  if (!file) throw new Error('사진을 골라 주세요.');
  if (!file.type.startsWith('image/')) throw new Error('사진 파일만 올릴 수 있어요.');
  if (file.size > MAX_FILE_BYTES) throw new Error('사진이 너무 커요. (최대 20MB)');

  const img = await loadImage(file);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!w || !h) throw new Error('사진을 열 수 없어요.');
  const side = Math.min(w, h);

  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff'; // 투명한 PNG는 흰 배경으로
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, SIZE, SIZE);
  return canvas.toDataURL('image/jpeg', 0.85);
}
