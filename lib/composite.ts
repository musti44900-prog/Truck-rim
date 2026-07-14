import { PreviewConfig, RimCrop, WheelPosition } from './types';

/**
 * Composites the exact rim image onto the truck photo at the given wheel positions.
 * The rim DESIGN is never regenerated - only scaled, color-matched to the scene,
 * lit, and feathered into the wheel well. An AI finishing pass can be plugged in
 * later via `applyAIFinish` (optional, see README).
 */
export async function compositeRimOnTruck(
  truckImageSrc: string,
  rimImageSrc: string,
  config: PreviewConfig
): Promise<string> {
  const truckImg = await loadImage(truckImageSrc);
  const rimImg = await loadImage(rimImageSrc);

  const canvas = document.createElement('canvas');
  canvas.width = truckImg.width;
  canvas.height = truckImg.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not get canvas context');

  ctx.drawImage(truckImg, 0, 0);

  // Strip the manufacturer photo's white studio background once, then reuse for both wheels
  const cleanRim = prepareCleanRim(rimImg);
  // Trace the rim's front face out of the 3/4-angle product shot and unwarp
  // it to a face-on circle. Without a crop, fall back to using the full image
  // as a square (legacy behaviour, looks tilted on slanted product photos).
  const faceOnRim = config.rimCrop
    ? prepareFaceOnRim(cleanRim, config.rimCrop)
    : cleanRim;
  const tireRatio = clamp(config.tireRatio ?? 0.78, 0.5, 1);

  drawRimAtWheel(ctx, faceOnRim, config.frontWheel, tireRatio);
  drawRimAtWheel(ctx, faceOnRim, config.rearWheel, tireRatio);

  return canvas.toDataURL('image/jpeg', 0.92);
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

// Removes the near-white studio background from product photos so it doesn't
// bleed through the gaps between spokes onto the truck. Cached per HTMLImageElement
// so we only walk the pixel buffer once per rim.
const cleanRimCache = new WeakMap<HTMLImageElement, HTMLCanvasElement>();
function prepareCleanRim(rimImg: HTMLImageElement): HTMLCanvasElement {
  const cached = cleanRimCache.get(rimImg);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = rimImg.naturalWidth || rimImg.width;
  c.height = rimImg.naturalHeight || rimImg.height;
  const cx = c.getContext('2d');
  if (!cx) return c;
  cx.drawImage(rimImg, 0, 0);

  try {
    const id = cx.getImageData(0, 0, c.width, c.height);
    const data = id.data;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const minRgb = Math.min(r, g, b);
      // Near-white pixels fade to transparent; smooth ramp avoids halos
      if (minRgb > 225) {
        const t = Math.min(1, (minRgb - 225) / 25);
        data[i + 3] = Math.round(data[i + 3] * (1 - t));
      }
    }
    cx.putImageData(id, 0, 0);
  } catch {
    // getImageData may fail on tainted canvases; fall back to raw image
  }
  cleanRimCache.set(rimImg, c);
  return c;
}

// "Face-on" correction: the user traces an ellipse over the rim's front face
// in the product photo. We affinely unwarp that ellipse into a circle that
// fills a square canvas, then mask away everything outside the circle — so
// the rim's visible barrel/side from a 3/4-angle shot is cut out and only the
// front face survives.
function prepareFaceOnRim(src: HTMLCanvasElement, crop: RimCrop): HTMLCanvasElement {
  const rx = Math.max(1, crop.rx);
  const ry = Math.max(1, crop.ry);
  // Output canvas resolution is driven by the ellipse so we don't lose detail
  // when the ellipse is small in the source.
  const size = Math.max(64, Math.round(Math.max(rx, ry) * 2));
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const cx = c.getContext('2d');
  if (!cx) return src;
  cx.imageSmoothingQuality = 'high';
  // Map the source ellipse to a centered unit circle of radius size/2:
  //   src -> translate(-crop.cx,-crop.cy) -> rotate(-θ) -> scale(R/rx,R/ry)
  //       -> translate(size/2, size/2) -> dest
  const R = size / 2;
  const rot = ((crop.rotation ?? 0) * Math.PI) / 180;
  cx.translate(R, R);
  cx.scale(R / rx, R / ry);
  cx.rotate(-rot);
  cx.translate(-crop.cx, -crop.cy);
  cx.drawImage(src, 0, 0);
  cx.setTransform(1, 0, 0, 1, 0, 0);
  // No inner mask here - drawRimAtWheel already feathers a circular cut at the
  // wheel-well boundary. A second mask only shrunk the rim inside its own
  // wheel hole, leaving a visible dark gap around it.
  return c;
}

// Auto-detect the rim's front face in a product photo. Walks the alpha-stripped
// rim canvas, takes the bounding box of non-white pixels, and returns that as
// an ellipse. Works perfectly for face-on shots (bbox is square -> circle);
// for 3/4-angle shots it gives the user a sensible starting point that they
// can then tighten down with the sliders.
export async function detectRimEllipse(rimImageSrc: string): Promise<RimCrop> {
  const img = await loadImage(rimImageSrc);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const fallback = (): RimCrop => {
    const r = Math.min(w, h) * 0.45;
    return { cx: w / 2, cy: h / 2, rx: r, ry: r, rotation: 0 };
  };
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return fallback();
  ctx.drawImage(img, 0, 0);
  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, w, h).data;
  } catch {
    return fallback();
  }
  let minX = w, minY = h, maxX = 0, maxY = 0, found = false;
  const step = Math.max(1, Math.floor(Math.min(w, h) / 240));
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const i = (y * w + x) * 4;
      if (Math.min(data[i], data[i + 1], data[i + 2]) < 220) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        found = true;
      }
    }
  }
  if (!found) return fallback();
  return {
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    rx: Math.max(8, (maxX - minX) / 2),
    ry: Math.max(8, (maxY - minY) / 2),
    rotation: 0,
  };
}

function drawRimAtWheel(
  ctx: CanvasRenderingContext2D,
  rim: HTMLCanvasElement,
  wheel: WheelPosition,
  tireRatio: number
) {
  const { x, y, rx, ry } = wheel;
  // The marker covers the whole wheel (tire + rim) as an ellipse. The actual
  // metal rim only fills the inner part - the outer ring remains the user's
  // real tire. We work with two radii so wheels seen at an angle (3/4 view)
  // get foreshortened correctly instead of looking like a flat sticker.
  const innerRx = rx * tireRatio;
  const innerRy = ry * tireRatio;
  // For offscreen processing we draw the rim as a perfect circle at the
  // *larger* of the two radii (to keep resolution), then squash it down to
  // the ellipse when painting to the main canvas via ctx.scale.
  const baseR = Math.max(innerRx, innerRy);
  const size = Math.max(2, Math.round(baseR * 2));

  // Read average color + brightness of the truck near this wheel so we can
  // make the rim sit in the same light as the rest of the photo.
  const ambient = sampleAmbient(ctx, x, y, rx, ry);

  // All rim post-processing happens on an offscreen canvas so we can layer
  // tint / lighting / shadow / mask and composite the result in one shot.
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const oc = off.getContext('2d');
  if (!oc) return;

  // 1) Clean rim, scaled to the inner (metal) part of the wheel.
  // We preserve the corrected rim's aspect ratio so a 3D-correction stretch
  // is not undone by squashing the canvas back to a square. The rim content
  // is centered; anything that extends beyond the wheel hole is clipped by
  // the circular mask in step 6.
  const fit = size / Math.min(rim.width, rim.height);
  const dw = rim.width * fit;
  const dh = rim.height * fit;
  oc.drawImage(rim, (size - dw) / 2, (size - dh) / 2, dw, dh);

  // 2) Scene color cast - subtle tint toward the photo's ambient color
  const mix = 0.18;
  const tr = Math.round(255 * (1 - mix) + ambient.r * mix);
  const tg = Math.round(255 * (1 - mix) + ambient.g * mix);
  const tb = Math.round(255 * (1 - mix) + ambient.b * mix);
  oc.globalCompositeOperation = 'multiply';
  oc.fillStyle = `rgb(${tr}, ${tg}, ${tb})`;
  oc.fillRect(0, 0, size, size);

  // 3) Brightness match - studio rims are usually brighter than real-world scenes
  const factor = Math.max(150, Math.min(255, Math.round(150 + ambient.brightness * 130)));
  oc.fillStyle = `rgb(${factor}, ${factor}, ${factor})`;
  oc.fillRect(0, 0, size, size);

  // 4) Directional lighting - top highlight, bottom shadow (assumes sun overhead)
  oc.globalCompositeOperation = 'overlay';
  const lit = oc.createLinearGradient(0, 0, 0, size);
  lit.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
  lit.addColorStop(0.5, 'rgba(128, 128, 128, 0)');
  lit.addColorStop(1, 'rgba(0, 0, 0, 0.30)');
  oc.fillStyle = lit;
  oc.fillRect(0, 0, size, size);

  // 5) Inner shadow ring - rim sits recessed inside the wheel well. Kept thin
  // so the rim still fills the wheel hole; previously this ate ~12% of the
  // disc and left an obvious dark gap between the rim and the tire.
  oc.globalCompositeOperation = 'source-over';
  const inner = oc.createRadialGradient(size / 2, size / 2, size * 0.30, size / 2, size / 2, size / 2);
  inner.addColorStop(0, 'rgba(0, 0, 0, 0)');
  inner.addColorStop(0.90, 'rgba(0, 0, 0, 0)');
  inner.addColorStop(0.98, 'rgba(0, 0, 0, 0.22)');
  inner.addColorStop(1, 'rgba(0, 0, 0, 0.4)');
  oc.fillStyle = inner;
  oc.fillRect(0, 0, size, size);

  // 6) Feathered circular mask - sharp-ish edge so the rim reaches the tire
  // bead instead of fading out early.
  oc.globalCompositeOperation = 'destination-in';
  const mask = oc.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  mask.addColorStop(0.97, 'rgba(0, 0, 0, 1)');
  mask.addColorStop(1, 'rgba(0, 0, 0, 0)');
  oc.fillStyle = mask;
  oc.fillRect(0, 0, size, size);

  // 7) Contact shadow under the rim, then paint the rim onto the main canvas.
  // Transform order matters:
  //   translate -> scale -> rotate -> drawImage
  // which is applied in reverse to the rim: it is first rotated in the wheel's
  // own circular frame (so lug nuts/spokes rotate physically), then squashed
  // into the marker's ellipse (so the rotation also gets foreshortened), then
  // placed at (x, y).
  const rotation = ((wheel.rotation ?? 0) * Math.PI) / 180;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(innerRx / baseR, innerRy / baseR);
  ctx.rotate(rotation);
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = baseR * 0.18;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = baseR * 0.06;
  ctx.drawImage(off, -baseR, -baseR, size, size);
  ctx.restore();

  // 8) Tire-bead shadow - soft dark ring where the tire rubber meets the rim's
  // outer lip, so the rim looks recessed *into* the tire instead of pasted on
  // top. Same elliptical scale, so the bead also foreshortens with the wheel.
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(innerRx / baseR, innerRy / baseR);
  const bead = ctx.createRadialGradient(0, 0, baseR * 0.95, 0, 0, baseR * 1.10);
  bead.addColorStop(0, 'rgba(0, 0, 0, 0)');
  bead.addColorStop(0.45, 'rgba(0, 0, 0, 0.55)');
  bead.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = bead;
  ctx.beginPath();
  ctx.arc(0, 0, baseR * 1.12, 0, Math.PI * 2);
  ctx.arc(0, 0, baseR * 0.92, 0, Math.PI * 2, true);
  ctx.fill('evenodd');
  ctx.restore();
}

// Samples a handful of points in the tire/wheel-well area around the marker so
// we can color- and brightness-match the rim to the actual photo. Offsets are
// scaled by rx horizontally and ry vertically so we land on the tire rubber
// even for elliptical (angled) wheels.
function sampleAmbient(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number
): { r: number; g: number; b: number; brightness: number } {
  const offsets: Array<[number, number]> = [
    [-1.15, -0.30],
    [1.15, -0.30],
    [0, -1.15],
    [0, 1.15],
    [-0.85, 0.85],
    [0.85, 0.85],
    [-1.20, 0.20],
    [1.20, 0.20],
  ];
  let r = 0;
  let g = 0;
  let b = 0;
  let count = 0;
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  for (const [dx, dy] of offsets) {
    const sx = Math.round(x + rx * dx);
    const sy = Math.round(y + ry * dy);
    if (sx < 0 || sy < 0 || sx >= w || sy >= h) continue;
    try {
      const d = ctx.getImageData(sx, sy, 1, 1).data;
      r += d[0];
      g += d[1];
      b += d[2];
      count++;
    } catch {
      // canvas may be tainted; skip
    }
  }
  if (count === 0) {
    return { r: 128, g: 128, b: 128, brightness: 0.5 };
  }
  const ar = r / count;
  const ag = g / count;
  const ab = b / count;
  return {
    r: ar,
    g: ag,
    b: ab,
    brightness: (ar + ag + ab) / (3 * 255),
  };
}

// Cache by src so repeated previews don't re-decode the same image - critical
// for the live placement step that re-composites on every slider tick.
const imageCache = new Map<string, Promise<HTMLImageElement>>();
function loadImage(src: string): Promise<HTMLImageElement> {
  const cached = imageCache.get(src);
  if (cached) return cached;
  const p = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => {
      imageCache.delete(src);
      reject(new Error(`Failed to load image: ${src}`));
    };
    img.src = src;
  });
  imageCache.set(src, p);
  return p;
}

/**
 * Placeholder for a future AI finishing pass.
 * Should ONLY improve lighting/shadow/edge realism around the wheels.
 * Must NOT change the rim design, truck body, paint, windows, tires, or background.
 *
 * Example future implementation (commented):
 *   const res = await fetch('/api/ai-blend', {
 *     method: 'POST',
 *     body: JSON.stringify({ image: compositedDataUrl, mask: wheelMaskDataUrl }),
 *   });
 */
export async function applyAIFinish(compositedDataUrl: string): Promise<string> {
  return compositedDataUrl;
}
