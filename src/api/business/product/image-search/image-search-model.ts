import { canQueryItem } from '/@/api/business/product/item/item-stage';
import type { Id } from '/@/types/id';

export type Candidate = { id: Id; fileId: Id; kind: string; code?: string };
export const libraries = {
  style: ['款式', 'productItem', 'images', 'product:item:query'],
  color: ['款色与成衣', 'productItem', 'colors', 'product:item:query'],
  pattern: ['图样', 'productItemTechPattern', 'picture', 'product:item:query'],
  paper: ['纸样', 'productItemTechPaper', 'picture', 'product:item:query'],
  fabric: ['面料', 'materialItem', 'imageIds', 'material:item:query'],
  accessory: ['辅料', 'materialAccessory', 'imageIds', 'material:accessory:query'],
} as const;
export type Library = keyof typeof libraries;
type Access = {
  permissionsReady: boolean;
  hasPermission(key: string): boolean;
  canViewField(resource: string, field: string): boolean;
};

export function availableLibraries(user: Access): Library[] {
  if (!user.permissionsReady || !user.hasPermission('product:imageSearch:query') || !user.hasPermission('support:file:query')) return [];
  return (Object.keys(libraries) as Library[]).filter((key) => {
    const [, resource, field, permission] = libraries[key];
    if (permission === 'product:item:query' && !canQueryItem(user)) return false;
    if ((key === 'paper' || key === 'pattern') && !user.hasPermission('product:item:techQuery')) return false;
    return user.hasPermission(permission) && user.canViewField(resource, field);
  });
}

export function archive(source: Library) {
  return source === 'accessory' ? 'materialAccessory' : source === 'fabric' ? 'materialItem' : 'productItem';
}

// 沿用旧图库的 32×32 离散余弦变换。先按行再按列计算，避免对每个系数重复计算三角函数。
const basis = Array.from({ length: 32 }, (_, frequency) =>
  Float64Array.from({ length: 32 }, (_, point) => Math.cos((2 * point + 1) * frequency * Math.PI / 64) * (frequency ? 1 : Math.SQRT1_2))
);

function transform(input: Float64Array) {
  const output = new Float64Array(1024);
  for (let row = 0; row < 32; row++) {
    for (let frequency = 0; frequency < 32; frequency++) {
      let sum = 0;
      for (let point = 0; point < 32; point++) sum += input[row * 32 + point] * basis[frequency][point];
      output[frequency * 32 + row] = sum;
    }
  }
  return output;
}

// 从同一张小图计算感知、均值和横向差异三组 64 位指纹。纯色面料保留颜色特征区分。
export function features(pixels: Uint8ClampedArray) {
  const gray = new Float64Array(1024);
  const blocks = new Float64Array(64);
  let sum = 0;
  for (let i = 0; i < gray.length; i++) {
    const offset = i * 4;
    gray[i] = (pixels[offset] * 299 + pixels[offset + 1] * 587 + pixels[offset + 2] * 114) / 1000;
    blocks[Math.floor(i / 128) * 8 + Math.floor((i % 32) / 4)] += gray[i] / 16;
    sum += gray[i];
  }
  const dct = transform(transform(gray));
  const threshold = Math.max(1e-7, dct.subarray(1).reduce((total, value) => total + Math.abs(value), 0) / 1023);
  const hash = new Uint8Array(64);
  for (let i = 0; i < 64; i++) {
    const y = Math.floor(i / 8);
    const x = i % 8;
    const offset = (4 * y + 2) * 32;
    if (dct[y * 32 + x] > threshold) hash[i] |= 1;
    if (blocks[i] > sum / 1024) hash[i] |= 2;
    if (gray[offset + Math.floor((x + 0.5) * 32 / 9)] > gray[offset + Math.floor((x + 1.5) * 32 / 9)]) hash[i] |= 4;
  }
  return { hash, pixels, flat: threshold === 1e-7 };
}

type Features = ReturnType<typeof features>;
export function similarity(left: Features, right: Features) {
  // 纯色图片没有可辨认的轮廓，直接比较三个通道的色差。
  if (left.flat && right.flat) {
    let color = 0;
    for (let p = 0; p < left.pixels.length; p++) if (p % 4 !== 3) color += Math.abs(left.pixels[p] - right.pixels[p]);
    return 100 * (1 - color / (1024 * 3 * 255));
  }
  let distance = 0;
  for (let i = 0; i < 64; i++) {
    const diff = left.hash[i] ^ right.hash[i];
    distance += (diff & 1 ? 5 : 0) + (diff & 2 ? 2 : 0) + (diff & 4 ? 3 : 0);
  }
  return 100 * (1 - distance / 640);
}

/** 先验证文件签名再解码，不加载链接、SVG、HTML 或文件中引用的外部内容。 */
export async function readImage(blob: Blob) {
  if (!blob.size || blob.size > 10 * 1024 * 1024) throw new Error('请选择 10 MB 以内的图片');
  const header = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  const match = (offset: number, values: number[]) => values.every((value, index) => header[offset + index] === value);
  if (!match(0, [255, 216, 255]) && !match(0, [137, 80, 78, 71, 13, 10, 26, 10])
      && !(match(0, [82, 73, 70, 70]) && match(8, [87, 69, 66, 80]))) {
    throw new Error('仅支持 JPG、PNG 和 WebP');
  }
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('浏览器无法处理图片');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 32, 32);
    ctx.drawImage(bitmap, 0, 0, 32, 32);
    const fingerprint = features(ctx.getImageData(0, 0, 32, 32).data);
    // 仅保留缩略图，解码后立即释放原图位图。缩略图只来自本地画布。
    const scale = Math.min(1, 360 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return { fingerprint, preview: canvas.toDataURL('image/webp', 0.84) };
  } finally {
    bitmap.close();
  }
}
