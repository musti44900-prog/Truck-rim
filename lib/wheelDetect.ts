import { DetectedWheel, WheelDetection } from './types';

// Wheel detection layer. The customer-facing flow asks "where are the wheels?"
// and never has the user click. We expose a single async function and pick the
// best available backend at runtime:
//
//   1. If NEXT_PUBLIC_WHEEL_DETECT_URL is set, POST the image there and use
//      whatever a server-side CV service (YOLO / Roboflow / SAM / custom)
//      returns. Expected response shape matches `RemoteDetection` below.
//   2. Otherwise fall back to a fast canvas heuristic that finds two dark,
//      roundish blobs in the lower half of the photo. Good enough for
//      side-view truck photos and gives the UI something to show in demos.
//
// The output is normalized to `WheelDetection` so downstream code (mask
// rendering, AI provider, canvas compositor) does not care which backend ran.

interface RemoteDetection {
  front: { cx: number; cy: number; rx: number; ry: number; confidence?: number };
  rear: { cx: number; cy: number; rx: number; ry: number; confidence?: number };
}

const REMOTE_URL = process.env.NEXT_PUBLIC_WHEEL_DETECT_URL;

export async function detectWheels(truckImageSrc: string): Promise<WheelDetection> {
  const img = await loadImage(truckImageSrc);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;

  if (REMOTE_URL) {
    try {
      const res = await fetch(REMOTE_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ image: truckImageSrc }),
      });
      if (res.ok) {
        const remote = (await res.json()) as RemoteDetection;
        return finalize(remote.front, remote.rear, w, h, 'cv-api');
      }
    } catch {
      // fall through to heuristic
    }
  }

  const { front, rear } = heuristicDetect(img, w, h);
  return finalize(front, rear, w, h, 'heuristic');
}

// Heuristic: scan the lower 60% of the image at a downsampled resolution,
// score every candidate (x,y,r) by the fraction of pixels inside the circle
// that are notably darker than the surrounding ring. Pick the best two
// candidates that are horizontally separated by at least 20% of the width.
function heuristicDetect(
  img: HTMLImageElement,
  w: number,
  h: number
): { front: Omit<DetectedWheel, 'confidence'> & { confidence: number }; rear: Omit<DetectedWheel, 'confidence'> & { confidence: number } } {
  const target = 160; // downsample width
  const scale = target / w;
  const sw = target;
  const sh = Math.max(1, Math.round(h * scale));
  const c = document.createElement('canvas');
  c.width = sw;
  c.height = sh;
  const ctx = c.getContext('2d');
  if (!ctx) return defaultPositions(w, h);
  ctx.drawImage(img, 0, 0, sw, sh);
  let gray: Uint8ClampedArray;
  try {
    gray = ctx.getImageData(0, 0, sw, sh).data;
  } catch {
    return defaultPositions(w, h);
  }
  // Pre-compute luminance
  const lum = new Float32Array(sw * sh);
  for (let i = 0; i < sw * sh; i++) {
    const o = i * 4;
    lum[i] = 0.299 * gray[o] + 0.587 * gray[o + 1] + 0.114 * gray[o + 2];
  }
  const yStart = Math.floor(sh * 0.35);
  const yEnd = sh;
  const rMin = Math.round(sw * 0.04);
  const rMax = Math.round(sw * 0.12);
  type Cand = { x: number; y: number; r: number; score: number };
  const cands: Cand[] = [];
  for (let r = rMin; r <= rMax; r += Math.max(1, Math.round((rMax - rMin) / 5))) {
    const rr = r * r;
    const ringR = r + 4;
    for (let y = yStart + r; y < yEnd - r; y += 3) {
      for (let x = r; x < sw - r; x += 3) {
        let inSum = 0, inCnt = 0, ringSum = 0, ringCnt = 0;
        for (let dy = -r; dy <= r; dy += 2) {
          for (let dx = -r; dx <= r; dx += 2) {
            const d2 = dx * dx + dy * dy;
            if (d2 > ringR * ringR) continue;
            const v = lum[(y + dy) * sw + (x + dx)];
            if (d2 <= rr) { inSum += v; inCnt++; } else { ringSum += v; ringCnt++; }
          }
        }
        if (!inCnt || !ringCnt) continue;
        const inAvg = inSum / inCnt;
        const ringAvg = ringSum / ringCnt;
        // Reward dark center + brighter ring (tire vs body/ground contrast)
        const score = (ringAvg - inAvg) - inAvg * 0.05;
        if (score > 0) cands.push({ x, y, r, score });
      }
    }
  }
  cands.sort((a, b) => b.score - a.score);
  // Pick best, then best that's at least 20% of width away horizontally
  const minSep = sw * 0.2;
  const first = cands[0];
  if (!first) return defaultPositions(w, h);
  const second = cands.find(c2 => Math.abs(c2.x - first.x) > minSep && Math.abs(c2.y - first.y) < sh * 0.15);
  if (!second) return defaultPositions(w, h);
  const a = first.x < second.x ? first : second;
  const b = first.x < second.x ? second : first;
  const toNatural = (c2: Cand, conf: number): DetectedWheel => ({
    cx: c2.x / scale,
    cy: c2.y / scale,
    rx: c2.r / scale,
    ry: c2.r / scale,
    rotation: 0,
    confidence: conf,
  });
  // Front of a parked truck is usually the wheel further from the camera centerline;
  // for a generic side shot we just call the left one "front" and the right one "rear"
  // — the compositor treats them identically.
  return { front: toNatural(a, 0.7), rear: toNatural(b, 0.7) };
}

function defaultPositions(w: number, h: number) {
  // Plausible side-view truck positions used when nothing else works.
  const r = Math.min(w, h) * 0.07;
  const y = h * 0.68;
  return {
    front: { cx: w * 0.27, cy: y, rx: r, ry: r, rotation: 0, confidence: 0.2 },
    rear: { cx: w * 0.73, cy: y, rx: r, ry: r, rotation: 0, confidence: 0.2 },
  };
}

function finalize(
  front: Omit<DetectedWheel, 'confidence'> & { confidence?: number },
  rear: Omit<DetectedWheel, 'confidence'> & { confidence?: number },
  w: number,
  h: number,
  source: WheelDetection['source']
): WheelDetection {
  const mk = (d: typeof front): DetectedWheel => ({
    cx: d.cx, cy: d.cy, rx: d.rx, ry: d.ry,
    rotation: d.rotation ?? 0,
    confidence: d.confidence ?? 0.5,
  });
  return {
    imageWidth: w,
    imageHeight: h,
    front: mk(front),
    rear: mk(rear),
    maskDataUrl: renderMask(w, h, mk(front), mk(rear)),
    source,
  };
}

// White ellipse over the two wheels on black. Inpainting models read this as
// "repaint inside white". We feather the edges slightly so the seam isn't hard.
function renderMask(w: number, h: number, front: DetectedWheel, rear: DetectedWheel): string {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#fff';
  for (const wd of [front, rear]) {
    ctx.beginPath();
    ctx.ellipse(wd.cx, wd.cy, wd.rx, wd.ry, ((wd.rotation ?? 0) * Math.PI) / 180, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.filter = 'blur(4px)';
  ctx.drawImage(c, 0, 0);
  return c.toDataURL('image/png');
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image for detection'));
    img.src = src;
  });
}
