import { Image } from 'https://deno.land/x/imagescript@1.3.0/mod.ts'

const SIZE = 512
const WHITE = 232 // channel value above which a pixel counts as background

/**
 * Removes the white background connected to the image border (flood fill),
 * so white details inside the creature (eyes, fur highlights) survive.
 * Returns a 512x512 PNG with transparency and a 224x224 thumbnail for the world view.
 */
export async function cutout(bytes: Uint8Array): Promise<{ full: Uint8Array; thumb: Uint8Array }> {
  const decoded = await Image.decode(bytes)
  if (!(decoded instanceof Image)) throw new Error('Unexpected animated image')
  const img = decoded.resize(SIZE, SIZE)
  const px = img.bitmap
  const w = img.width
  const h = img.height
  const isWhite = (p: number) => px[p * 4] > WHITE && px[p * 4 + 1] > WHITE && px[p * 4 + 2] > WHITE

  const seen = new Uint8Array(w * h)
  const stack: number[] = []
  const visit = (p: number) => {
    if (!seen[p] && isWhite(p)) {
      seen[p] = 1
      stack.push(p)
    }
  }
  for (let x = 0; x < w; x++) {
    visit(x)
    visit((h - 1) * w + x)
  }
  for (let y = 0; y < h; y++) {
    visit(y * w)
    visit(y * w + w - 1)
  }
  while (stack.length) {
    const p = stack.pop()!
    px[p * 4 + 3] = 0
    const x = p % w
    if (x > 0) visit(p - 1)
    if (x < w - 1) visit(p + 1)
    if (p >= w) visit(p - w)
    if (p < w * (h - 1)) visit(p + w)
  }
  const full = await img.encode(1)
  const thumb = await img.resize(224, 224).encode(3)
  return { full, thumb }
}
