import jpeg from 'jpeg-js';

// Post-generation sanity check. The image-edit models occasionally ignore the
// scene prompt and return an isolated rim on white, a product collage, or a
// crop with no truck in it. We catch the most common failure modes here so
// the client can surface a real error instead of presenting garbage to the
// user. Two layers run in parallel:
//   1) Header parse + JPEG border-pixel decode (no extra API cost).
//   2) Optional Gemini Vision verdict (only if GEMINI_API_KEY is set).
// Either signal is enough to reject the render.

export type VerifyCode =
  | 'PRODUCT_SHOT'
  | 'UNCHANGED_OUTPUT'
  | 'COLLAGE_DETECTED'
  | 'VISION_REJECTED'
  | 'DECODE_FAILED';

export interface VerifyResult {
  ok: boolean;
  code?: VerifyCode;
  reason?: string;
  detail?: string;
  // Diagnostic numbers kept so we can debug from server logs without storing
  // the actual images.
  metrics?: Record<string, number | string>;
}

// Read image dimensions straight from PNG/JPEG headers. No decode, no lib.
export function imageSize(dataUrl: string): { w: number; h: number } | null {
  const m = /^data:[^;]+;base64,(.+)$/.exec(dataUrl);
  if (!m) return null;
  const buf = Buffer.from(m[1], 'base64');
  if (buf.length < 24) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let off = 2;
    while (off < buf.length - 8) {
      if (buf[off] !== 0xff) return null;
      const marker = buf[off + 1];
      const len = buf.readUInt16BE(off + 2);
      if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7)) {
        return { w: buf.readUInt16BE(off + 7), h: buf.readUInt16BE(off + 5) };
      }
      off += 2 + len;
    }
  }
  return null;
}

// Decode a JPEG data URL exactly once and derive every metric we need from
// the resulting pixel buffer. Two passes over a 1-2 MP JPEG used to take
// 0.5-1s combined; folding them into a single decode brings verify cost
// down to a fixed ~250-400 ms regardless of input size.
interface DecodedStats {
  border: { whitePct: number; uniformPct: number };
  grayThumb: Uint8Array;
  // Seam detection signal: how strong the strongest internal vertical /
  // horizontal luminance discontinuity is, expressed as the ratio of the
  // largest center-region jump to the median jump. Values around 1 mean a
  // natural scene (gradients everywhere). Values > ~3.5 indicate a hard
  // edge — the signature of a side-by-side collage where the model dropped
  // the rim reference next to the truck instead of editing it in place.
  seam: { vScore: number; hScore: number };
}

function decodeJpegStats(dataUrl: string, thumbSize = 32): DecodedStats | null {
  const m = /^data:image\/jpe?g;base64,(.+)$/i.exec(dataUrl);
  if (!m) return null;
  let decoded;
  try {
    decoded = jpeg.decode(Buffer.from(m[1], 'base64'), { useTArray: true, maxMemoryUsageInMB: 1024 });
  } catch {
    return null;
  }
  const { width: w, height: h, data } = decoded;

  // Pass 1: border ring sample for product-shot detection.
  const samples: [number, number, number][] = [];
  const stride = Math.max(1, Math.floor(Math.max(w, h) / 120));
  const push = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    samples.push([data[i], data[i + 1], data[i + 2]]);
  };
  for (let x = 0; x < w; x += stride) {
    push(x, 0); push(x, h - 1);
  }
  for (let y = 0; y < h; y += stride) {
    push(0, y); push(w - 1, y);
  }
  let whites = 0;
  let sumR = 0, sumG = 0, sumB = 0;
  for (const [r, g, b] of samples) {
    if (r >= 240 && g >= 240 && b >= 240) whites++;
    sumR += r; sumG += g; sumB += b;
  }
  const n = samples.length || 1;
  const meanR = sumR / n, meanG = sumG / n, meanB = sumB / n;
  let near = 0;
  for (const [r, g, b] of samples) {
    if (Math.abs(r - meanR) < 14 && Math.abs(g - meanG) < 14 && Math.abs(b - meanB) < 14) near++;
  }

  // Pass 2: grayscale thumb for perceptual diff against the input.
  const thumb = new Uint8Array(thumbSize * thumbSize);
  for (let y = 0; y < thumbSize; y++) {
    const sy = Math.min(h - 1, Math.floor((y + 0.5) * h / thumbSize));
    for (let x = 0; x < thumbSize; x++) {
      const sx = Math.min(w - 1, Math.floor((x + 0.5) * w / thumbSize));
      const i = (sy * w + sx) * 4;
      // Rec. 601 luma. JPEG color channels are already in 0-255.
      thumb[y * thumbSize + x] = (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114) | 0;
    }
  }

  // Pass 3: column / row mean luma, then look for a sharp internal jump.
  // A collage where rim sits next to truck shows up as a single column (or
  // row) whose neighbour differs by 25+ luma units while the rest of the
  // image transitions smoothly. We compute column means by sampling every
  // 4th pixel for speed; on a 1.5 MP frame this stays under ~10 ms.
  const colMeans = new Float32Array(w);
  const rowMeans = new Float32Array(h);
  const yStep = Math.max(1, Math.floor(h / 200));
  const xStep = Math.max(1, Math.floor(w / 200));
  for (let x = 0; x < w; x++) {
    let s = 0, c = 0;
    for (let y = 0; y < h; y += yStep) {
      const i = (y * w + x) * 4;
      s += data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
      c++;
    }
    colMeans[x] = c ? s / c : 0;
  }
  for (let y = 0; y < h; y++) {
    let s = 0, c = 0;
    for (let x = 0; x < w; x += xStep) {
      const i = (y * w + x) * 4;
      s += data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
      c++;
    }
    rowMeans[y] = c ? s / c : 0;
  }
  return {
    border: { whitePct: whites / n, uniformPct: near / n },
    grayThumb: thumb,
    seam: {
      vScore: seamScore(colMeans),
      hScore: seamScore(rowMeans),
    },
  };
}

// Look for a single sharp discontinuity in a luminance profile, ignoring the
// outer 15% (those are just frame edges) and ignoring the centre's natural
// vignette. Returns the ratio of the strongest jump in the central band to
// the median jump across the whole profile. A clean photo lands near 1-2;
// a collage with a hard seam lands around 5-10.
function seamScore(profile: Float32Array): number {
  const len = profile.length;
  if (len < 40) return 1;
  const diffs = new Float32Array(len - 1);
  for (let i = 0; i < len - 1; i++) diffs[i] = Math.abs(profile[i + 1] - profile[i]);
  // Median of all diffs (cheap-and-cheerful via copy + sort).
  const sorted = Array.from(diffs).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] || 1;
  // Peak diff in the centre 70% — collages put the seam near the middle,
  // not the edges, and ignoring the outer band kills false positives from
  // letterbox bars or rolled-off lens vignetting.
  const lo = Math.floor(len * 0.15);
  const hi = Math.floor(len * 0.85);
  let peak = 0;
  for (let i = lo; i < hi; i++) if (diffs[i] > peak) peak = diffs[i];
  return peak / Math.max(median, 0.5);
}

// Mean absolute difference between two grayscale thumbs in [0,255]. Used as a
// crude perceptual diff: AI runs that genuinely repainted the wheels return
// values well above the JPEG-recompression floor (typically 10-40), whereas
// an untouched passthrough lands in single digits.
function thumbDiff(a: Uint8Array, b: Uint8Array): number {
  if (a.length !== b.length) return 255;
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / a.length;
}

// Gemini Vision verdict. Cheap (~$0.0001) JSON-mode classification of the
// output image. Skipped when no key is configured.
async function geminiVerdict(outputDataUrl: string): Promise<{ ok: boolean; reason?: string } | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const m = /^data:([^;]+);base64,(.+)$/.exec(outputDataUrl);
  if (!m) return null;
  const model = process.env.GEMINI_VERIFY_MODEL || 'gemini-2.5-flash';
  const instruction =
    'You are reviewing the output of an AI photo-editor whose job was to replace the wheel rims on a pickup truck in a user-supplied photo. ' +
    'Look at the image and answer JSON only: {"hasTruck":bool,"isolatedRim":bool,"productShot":bool,"collage":bool,"reason":string}. ' +
    'hasTruck=true ONLY if a real pickup truck or SUV body fills most of the frame. ' +
    'isolatedRim=true if the image is just a wheel/rim with no vehicle. ' +
    'productShot=true if the rim sits on a flat studio background. ' +
    'collage=true if the image shows multiple panels or a grid. ' +
    'reason: one short sentence describing what is actually in the image.';
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: instruction }, { inlineData: { mimeType: m[1], data: m[2] } }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0 },
      }),
    }
  ).catch(() => null);
  if (!res || !res.ok) return null;
  const j = (await res.json().catch(() => null)) as
    | { candidates?: { content?: { parts?: { text?: string }[] } }[] }
    | null;
  const text = j?.candidates?.[0]?.content?.parts?.find(p => p.text)?.text;
  if (!text) return null;
  try {
    const v = JSON.parse(text) as {
      hasTruck?: boolean; isolatedRim?: boolean; productShot?: boolean; collage?: boolean; reason?: string;
    };
    const bad = v.isolatedRim || v.productShot || v.collage || v.hasTruck === false;
    if (bad) return { ok: false, reason: v.reason || 'AI returned an image that is not a truck scene' };
    return { ok: true };
  } catch {
    return null;
  }
}

export async function verifyOutput(
  inputDataUrl: string,
  outputDataUrl: string
): Promise<VerifyResult> {
  const inSize = imageSize(inputDataUrl);
  const outSize = imageSize(outputDataUrl);
  if (!outSize) {
    return { ok: false, code: 'DECODE_FAILED', reason: "AI returned an image we couldn't decode", detail: 'The render came back in an unsupported format.' };
  }
  const metrics: Record<string, number | string> = {
    outW: outSize.w, outH: outSize.h,
  };
  if (inSize) {
    metrics.inW = inSize.w; metrics.inH = inSize.h;
    const inAR = inSize.w / inSize.h;
    const outAR = outSize.w / outSize.h;
    metrics.arDrift = +(Math.abs(outAR - inAR) / inAR).toFixed(3);
    // We used to hard-reject on aspect-ratio drift, but that produced false
    // positives whenever the AI cropped or letterboxed a frame whose rim
    // edit was actually correct. The only question we care about is "did
    // the rim get placed on the truck?" — AR drift doesn't answer that, so
    // we keep it as a metric only.
  }
  // Decode the input + output JPEGs in parallel so the two ~250 ms decodes
  // overlap on the event loop. Both metrics (border ring + gray thumb) come
  // out of a single decode per image now.
  const [inStats, outStats] = await Promise.all([
    Promise.resolve(decodeJpegStats(inputDataUrl)),
    Promise.resolve(decodeJpegStats(outputDataUrl)),
  ]);
  if (outStats) {
    const border = outStats.border;
    metrics.borderWhite = +border.whitePct.toFixed(3);
    metrics.borderUniform = +border.uniformPct.toFixed(3);
    if (border.whitePct > 0.55 || border.uniformPct > 0.82) {
      return {
        ok: false,
        code: 'PRODUCT_SHOT',
        reason: 'AI returned a product shot instead of editing your photo',
        detail: 'The edges of the render are mostly a flat studio backdrop, which means the AI dropped in a stock rim image instead of placing the rim on your truck. This usually happens when the truck photo is too dark, too small, or shot from an awkward angle.',
        metrics,
      };
    }
    // Collage / side-by-side detection. When the model bails on in-place
    // editing it tends to return "truck on the left, rim on the right" with
    // a sharp seam between the two halves. seamScore divides the strongest
    // central luminance jump by the median jump across the profile, so a
    // natural scene reads as 1-2 and a hard collage seam climbs to 5+. The
    // 4.0 threshold is conservative enough that real photos with a high-
    // contrast object near the centre (e.g. truck against bright sky) still
    // pass.
    const seam = outStats.seam;
    metrics.seamV = +seam.vScore.toFixed(2);
    metrics.seamH = +seam.hScore.toFixed(2);
    if (seam.vScore > 4 || seam.hScore > 4) {
      return {
        ok: false,
        code: 'COLLAGE_DETECTED',
        reason: 'AI returned a side-by-side layout instead of editing your photo',
        detail: "The render came back as a collage — your truck on one side and the rim reference on the other — instead of the rim mounted on the truck's wheels. We'll automatically re-roll the render; if it keeps happening, try a clearer side-on photo where both wheels are visible.",
        metrics,
      };
    }
  }
  // Unchanged-output detection. The prompt explicitly tells the model to
  // return the input photo unchanged if it can't place the rim, and we've
  // also seen Nano Banana occasionally short-circuit and pass the input
  // straight through on hard scenes. Compare 32x32 luminance thumbs: a real
  // edit moves the wheel pixels enough that mean abs diff is well above the
  // JPEG-recompression noise floor (~3-5).
  if (inStats && outStats) {
    const diff = thumbDiff(inStats.grayThumb, outStats.grayThumb);
    metrics.thumbDiff = +diff.toFixed(2);
    if (diff < 6) {
      return {
        ok: false,
        code: 'UNCHANGED_OUTPUT',
        reason: "AI couldn't place the rim on your truck",
        detail: "The render came back almost identical to your upload, which means the model gave up on the edit rather than risk a bad result. This usually happens when the wheels are too small in the frame, partially hidden, or shot at an awkward angle. Try a side-on photo where both wheels are clearly visible.",
        metrics,
      };
    }
  }
  const vision = await geminiVerdict(outputDataUrl);
  if (vision) {
    metrics.visionUsed = 1;
    if (!vision.ok) {
      return {
        ok: false,
        code: 'VISION_REJECTED',
        reason: 'AI render failed quality check',
        detail: vision.reason || 'Our verification model rejected the AI output. Most often this is because the truck photo is too low-resolution or the rim couldn\'t be fit to the wheels.',
        metrics,
      };
    }
  }
  return { ok: true, metrics };
}
