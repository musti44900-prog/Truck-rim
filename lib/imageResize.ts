// Client-side image downscale before we hand the photo to the AI pipeline.
// Modern phone cameras produce 4-8 MP JPEGs that bloat the API request body
// (base64 adds ~33%) and force the server to re-upload to fal storage. fal /
// nano-banana already operates around 1-2 MP internally, so resizing the
// long edge to ~1536 px is a pure win: smaller upload, no extra storage hop,
// no visible quality change in the final render.

export interface ResizeOptions {
  // Cap the long edge at this many pixels. 1536 keeps detail on wheels while
  // dropping a 4032×3024 phone photo to ~480 KB JPEG.
  maxEdge?: number;
  // JPEG quality. 0.85 is the sweet spot for photographic content.
  quality?: number;
  // Output mime. JPEG is preferred — PNG re-encodes are huge and pointless
  // for photo input.
  mime?: 'image/jpeg' | 'image/webp';
}

const DEFAULTS: Required<ResizeOptions> = {
  maxEdge: 1536,
  quality: 0.85,
  mime: 'image/jpeg',
};

// Resize a File / data URL down to a JPEG data URL. Returns the original
// data URL untouched if the browser can't decode the image (rare; falls
// back to the raw upload so we never block the flow).
export async function resizeImage(
  source: File | string,
  opts: ResizeOptions = {}
): Promise<string> {
  const { maxEdge, quality, mime } = { ...DEFAULTS, ...opts };
  const src = typeof source === 'string' ? source : await fileToDataUrl(source);

  const img = await loadImage(src).catch(() => null);
  if (!img) return src;

  const longEdge = Math.max(img.naturalWidth, img.naturalHeight);
  // Already small enough: skip the re-encode so we don't lose information
  // to a needless quality pass.
  if (longEdge <= maxEdge) {
    if (typeof source === 'string') return source;
    return src;
  }

  const scale = maxEdge / longEdge;
  const w = Math.round(img.naturalWidth * scale);
  const h = Math.round(img.naturalHeight * scale);

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return src;
  // Higher-quality downsample. Default is "low" in some browsers which
  // produces visible aliasing on truck details.
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);

  try {
    return canvas.toDataURL(mime, quality);
  } catch {
    return src;
  }
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error ?? new Error('read failed'));
    r.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image decode failed'));
    img.src = src;
  });
}
