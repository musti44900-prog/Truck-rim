import type { WheelDetection } from '@/lib/types';

// Provider abstraction. Each implementation translates our internal request
// shape into the model's API call and returns a composited image data URL.
// Add new providers here without touching the route handler.

export interface ProviderRequest {
  truckImage: string;          // data URL of the user's truck photo
  rimImage: string;            // absolute URL to the rim product photo
  rimName?: string;
  rimBrand?: string;
  truckLabel?: string;
  detection: WheelDetection;   // includes maskDataUrl
}

export interface Provider {
  name: string;
  generate: (req: ProviderRequest) => Promise<string>;
}

function prompt(req: ProviderRequest, multiImage = false): string {
  const subject = req.truckLabel ?? 'pickup truck';
  const rim = req.rimName ? `${req.rimBrand ?? ''} ${req.rimName}`.trim() : 'aftermarket wheels';
  if (multiImage) {
    // The critical failure mode we see in production is the model returning
    // ONLY the rim (the second input photo) instead of the edited truck. To
    // counter that we (a) state the required output composition first and in
    // the most direct terms, (b) explicitly enumerate the wrong outputs to
    // suppress, and (c) repeat the truck-preservation contract at the end.
    return [
      // 1) Output contract — first sentence carries the most weight.
      `OUTPUT: a single edited copy of the FIRST input photo. The output photo MUST contain the entire ${subject} from the first photo (body, cab, bed, tires, windows, background) with ONLY its wheel rims changed.`,
      // 2) Role of each input.
      `The first input photo is the SCENE you are editing. The second input photo is a DESIGN REFERENCE for the rim only — it is not the scene, it is not the subject, and it must NOT appear in the output.`,
      `Rim to install: ${rim}.`,
      // 3) Hard "do not" list, naming the actual failure modes.
      `FORBIDDEN OUTPUTS (do NOT produce any of these): an isolated rim on a white/grey/transparent background; a product shot of the rim alone; a close-up of a wheel with no truck visible; a collage, grid, or side-by-side; the second input photo passed through unchanged or lightly stylized; a different vehicle from the second photo; the rim floating in space; any layout where the truck is missing, cropped out, or smaller than 60% of the frame.`,
      // 4) How to read the reference image.
      `The reference photo may be (a) a single rim on a plain background, (b) a 2x2 or 1xN grid of the same rim from multiple angles, (c) the rim mounted on a tire, or (d) the rim installed on another vehicle. In every case extract ONLY the rim's design — number of spokes, spoke shape, finish, lip depth, center cap. Discard the reference's background, tire rubber, and host vehicle.`,
      // 5) Perspective handling per wheel.
      `Render the rim at the correct perspective for each visible wheel of the truck in the first photo: face-on wheels get a circular rim, three-quarter wheels get an ellipse foreshortened along the truck's axis. Treat the front and rear wheels independently.`,
      // 6) Truck preservation contract.
      `Keep EXACTLY the same as the first photo: truck make/model/paint/badges/windows/ride-height/fender-flares, the rubber tires (sidewall and tread), the ground, the background, the lighting direction, the camera angle, the framing, and the aspect ratio. Do not move, zoom, rotate, recolor, or restyle the truck.`,
      // 7) Realism polish.
      `Add a soft contact shadow under each tire, darken the brake/caliper area behind the spokes, and let scene light reflect naturally on polished rim surfaces so the rim does not look pasted on.`,
      // 8) Fidelity to the reference design.
      `Rim fidelity is critical: spoke count, spoke geometry, finish (chrome / matte black / gloss black / machined / two-tone), lip depth, and center cap MUST match the reference. Do not invent a new rim design.`,
      // 9) Anti-collage / framing contract. The single most common failure
      // is the model returning a side-by-side layout: truck on one side,
      // reference rim on the other. Spell out that the canvas is ONE scene.
      `The output is a single photographic frame with NO inset, NO sidebar, NO secondary panel, and NO reference image visible. The output aspect ratio MUST match the first input photo. Do not pad, letterbox, or extend the canvas to fit the rim reference beside the truck.`,
      // 10) Final reminder of the output contract — repeated on purpose.
      `Return ONE photograph that is clearly the same scene as the first input, just with new rims on the wheels. If you cannot place the rim inside the truck's wheels, return the first photo unchanged rather than an isolated rim or a collage.`,
    ].join(' ');
  }
  return [
    `Edit the input photo so the ${subject}'s wheel rims are replaced with the supplied reference rim (${rim}).`,
    `The output MUST show the entire truck and scene from the input, with ONLY the rims changed. Never return an isolated rim, a product shot, or a different vehicle.`,
    `Keep the truck body, paint, windows, rubber tires, background, lighting, and camera angle EXACTLY as in the input.`,
    `Match the rim's perspective to each wheel: face-on where the wheel faces the camera, foreshortened where it tilts.`,
    `Add realistic shadows, contact darkening, and ambient reflections so the rim sits inside the wheel well naturally.`,
    `Do not invent new rim designs — use the reference image as the source of truth.`,
  ].join(' ');
}

// Common negative prompt for providers that accept one. Names every failure
// mode we've actually observed in production runs.
const NEGATIVE_PROMPT =
  'isolated rim, lone wheel, rim on white background, rim on grey background, product photo, studio shot, transparent background, collage, side-by-side, grid layout, 2x2 layout, multi-panel, watermark, text, logo overlay, different vehicle, car not truck, cropped truck, missing truck, truck removed, floating rim, rim in space, rim larger than truck, close-up of wheel only, cartoon, illustration, render, 3d model, CGI';

// fal.ai — default to Nano Banana Pro (Gemini 3 Pro Image). It's by far the
// strongest model on fal for "edit this photo in place using the other image
// as a design reference". Seedream v4 tends to produce collages for this kind
// of multi-image task. Override the model with FAL_ENDPOINT if needed.
const falProvider: Provider = {
  name: 'fal-nano-banana-pro',
  async generate(req) {
    const key = process.env.FAL_KEY;
    if (!key) throw new Error('FAL_KEY missing');
    const endpoint = process.env.FAL_ENDPOINT
      || 'https://fal.run/fal-ai/nano-banana-pro/edit';
    // Truck photo arrives as a data URL from the browser. fal accepts data
    // URLs inline but they bloat the payload; for >1.5MB images we upload to
    // fal storage first so the model only fetches a short URL.
    const truckUrl = await ensureRemoteUrl(req.truckImage, key);
    // Force the output aspect ratio to match the truck photo. With 'auto' the
    // model is free to pick a square frame, which it interprets as room to
    // place the rim reference side-by-side with the truck — i.e. a collage
    // output where the rim sits next to the truck instead of on its wheels.
    // Pinning the ratio removes that affordance and keeps the model in
    // "edit-in-place" mode.
    const aspectRatio = aspectRatioFromImage(req.truckImage);
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { authorization: `Key ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        prompt: prompt(req, true),
        image_urls: [truckUrl, req.rimImage],
        num_images: 1,
        aspect_ratio: aspectRatio,
        output_format: 'jpeg',
      }),
    });
    if (!res.ok) throw new Error(`fal ${res.status}: ${await res.text()}`);
    const json = (await res.json()) as { images?: { url: string }[]; image?: { url: string } };
    const url = json.images?.[0]?.url ?? json.image?.url;
    if (!url) throw new Error('fal: no image in response');
    return urlToDataUrl(url);
  },
};

// Replicate — flux fill / SDXL inpaint. Pin a specific version once chosen.
const replicateProvider: Provider = {
  name: 'replicate',
  async generate(req) {
    const token = process.env.REPLICATE_API_TOKEN;
    if (!token) throw new Error('REPLICATE_API_TOKEN missing');
    const version = process.env.REPLICATE_VERSION
      || 'black-forest-labs/flux-fill-pro';
    // flux-fill-pro takes {image, mask, prompt}. A separate "reference"
    // parameter isn't supported by that model — passing the rim URL inside
    // the prompt and relying on the truck mask is the closest we can get on
    // Replicate without switching models.
    const create = await fetch(`https://api.replicate.com/v1/models/${version}/predictions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        input: {
          image: req.truckImage,
          mask: req.detection.maskDataUrl,
          prompt: prompt(req),
          negative_prompt: NEGATIVE_PROMPT,
        },
      }),
    });
    if (!create.ok) throw new Error(`replicate ${create.status}: ${await create.text()}`);
    const pred = (await create.json()) as { id: string; urls: { get: string }; status: string };
    // Poll
    for (let i = 0; i < 60; i++) {
      await new Promise(r => setTimeout(r, 1500));
      const p = await fetch(pred.urls.get, { headers: { authorization: `Bearer ${token}` } });
      const j = (await p.json()) as { status: string; output?: string | string[]; error?: string };
      if (j.status === 'succeeded' && j.output) {
        const out = Array.isArray(j.output) ? j.output[0] : j.output;
        return urlToDataUrl(out);
      }
      if (j.status === 'failed' || j.status === 'canceled') throw new Error(`replicate: ${j.error}`);
    }
    throw new Error('replicate: timed out');
  },
};

// Google Gemini — "Nano Banana" image editing (gemini-2.5-flash-image-preview).
const geminiProvider: Provider = {
  name: 'gemini-nano-banana',
  async generate(req) {
    const key = process.env.GEMINI_API_KEY;
    if (!key) throw new Error('GEMINI_API_KEY missing');
    const model = process.env.GEMINI_IMAGE_MODEL || 'gemini-2.5-flash-image-preview';
    const truckPart = await dataUrlToInlinePart(req.truckImage);
    const rimPart = await urlToInlinePart(req.rimImage);
    const maskPart = req.detection.maskDataUrl
      ? await dataUrlToInlinePart(req.detection.maskDataUrl)
      : null;
    const parts: unknown[] = [{ text: prompt(req) }, truckPart, rimPart];
    if (maskPart) parts.push(maskPart);
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts }] }),
      }
    );
    if (!res.ok) throw new Error(`gemini ${res.status}: ${await res.text()}`);
    const j = (await res.json()) as {
      candidates?: { content?: { parts?: { inlineData?: { mimeType: string; data: string } }[] } }[];
    };
    const inline = j.candidates?.[0]?.content?.parts?.find(p => p.inlineData)?.inlineData;
    if (!inline) throw new Error('gemini: no inline image in response');
    return `data:${inline.mimeType};base64,${inline.data}`;
  },
};

// ByteDance Seedream — most commonly accessed via fal.ai under fal-ai/bytedance/seedream.
// We share the falProvider transport but point at a different endpoint when SEEDREAM_API_KEY is set.
const seedreamProvider: Provider = {
  name: 'seedream',
  async generate(req) {
    const key = process.env.SEEDREAM_API_KEY || process.env.FAL_KEY;
    if (!key) throw new Error('SEEDREAM_API_KEY missing');
    const endpoint = process.env.SEEDREAM_ENDPOINT
      || 'https://fal.run/fal-ai/bytedance/seedream/v4/edit';
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { authorization: `Key ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        image_urls: [req.truckImage, req.rimImage],
        mask_url: req.detection.maskDataUrl,
        prompt: prompt(req, true),
        negative_prompt: NEGATIVE_PROMPT,
      }),
    });
    if (!res.ok) throw new Error(`seedream ${res.status}: ${await res.text()}`);
    const json = (await res.json()) as { images?: { url: string }[] };
    const url = json.images?.[0]?.url;
    if (!url) throw new Error('seedream: no image');
    return urlToDataUrl(url);
  },
};

export function pickProvider(): Provider | null {
  const forced = process.env.AI_PROVIDER?.toLowerCase();
  const all: Record<string, Provider> = {
    fal: falProvider,
    replicate: replicateProvider,
    gemini: geminiProvider,
    'nano-banana': geminiProvider,
    seedream: seedreamProvider,
  };
  if (forced && all[forced]) return all[forced];
  if (process.env.FAL_KEY) return falProvider;
  if (process.env.REPLICATE_API_TOKEN) return replicateProvider;
  if (process.env.GEMINI_API_KEY) return geminiProvider;
  if (process.env.SEEDREAM_API_KEY) return seedreamProvider;
  return null;
}

// Read the truck photo's actual aspect ratio from its JPEG/PNG header and
// snap it to the closest value nano-banana-pro accepts. The model only
// honours a fixed set of ratios; sending an exact decimal is rejected.
// Falls back to '4:3' (the most common phone landscape) if the header can't
// be parsed — never crashes the request over a sizing detail.
function aspectRatioFromImage(dataUrl: string): string {
  const m = /^data:[^;]+;base64,(.+)$/.exec(dataUrl);
  if (!m) return '4:3';
  const buf = Buffer.from(m[1], 'base64');
  if (buf.length < 24) return '4:3';
  let w = 0, h = 0;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    w = buf.readUInt32BE(16); h = buf.readUInt32BE(20);
  } else if (buf[0] === 0xff && buf[1] === 0xd8) {
    let off = 2;
    while (off < buf.length - 8) {
      if (buf[off] !== 0xff) break;
      const marker = buf[off + 1];
      const len = buf.readUInt16BE(off + 2);
      if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7)) {
        h = buf.readUInt16BE(off + 5); w = buf.readUInt16BE(off + 7);
        break;
      }
      off += 2 + len;
    }
  }
  if (!w || !h) return '4:3';
  const ratio = w / h;
  // Candidates supported by nano-banana-pro. Pick the closest by absolute
  // log-ratio so e.g. 1.4 maps to 4:3 (1.333) not 3:2 (1.5).
  const candidates: [string, number][] = [
    ['1:1', 1], ['4:3', 4 / 3], ['3:4', 3 / 4],
    ['16:9', 16 / 9], ['9:16', 9 / 16],
    ['3:2', 3 / 2], ['2:3', 2 / 3],
    ['5:4', 5 / 4], ['4:5', 4 / 5],
    ['21:9', 21 / 9],
  ];
  let best = candidates[0][0];
  let bestDist = Infinity;
  for (const [label, value] of candidates) {
    const d = Math.abs(Math.log(ratio) - Math.log(value));
    if (d < bestDist) { bestDist = d; best = label; }
  }
  return best;
}

async function urlToDataUrl(url: string): Promise<string> {
  if (url.startsWith('data:')) return url;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`fetch result image: ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  const mime = r.headers.get('content-type') || 'image/png';
  return `data:${mime};base64,${buf.toString('base64')}`;
}

// Upload data URLs to fal storage when they get big — fal's sync endpoints
// accept inline data URLs but the JSON payload limit is around a few MB and
// truck photos easily blow past that. For small payloads we pass through.
async function ensureRemoteUrl(url: string, key: string): Promise<string> {
  if (!url.startsWith('data:')) return url;
  const m = /^data:([^;]+);base64,(.+)$/.exec(url);
  if (!m) return url;
  const mime = m[1];
  const bytes = Buffer.from(m[2], 'base64');
  if (bytes.length < 1_500_000) return url;
  try {
    const init = await fetch('https://rest.alpha.fal.ai/storage/upload/initiate', {
      method: 'POST',
      headers: { authorization: `Key ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ file_name: `truck.${mime.split('/')[1] || 'jpg'}`, content_type: mime }),
    });
    if (!init.ok) return url;
    const { upload_url, file_url } = (await init.json()) as { upload_url: string; file_url: string };
    const put = await fetch(upload_url, {
      method: 'PUT',
      headers: { 'content-type': mime },
      body: bytes,
    });
    if (!put.ok) return url;
    return file_url;
  } catch {
    return url;
  }
}

async function dataUrlToInlinePart(dataUrl: string): Promise<unknown> {
  const m = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
  if (!m) throw new Error('bad data url');
  return { inlineData: { mimeType: m[1], data: m[2] } };
}

async function urlToInlinePart(url: string): Promise<unknown> {
  if (url.startsWith('data:')) return dataUrlToInlinePart(url);
  const r = await fetch(url);
  const buf = Buffer.from(await r.arrayBuffer());
  const mime = r.headers.get('content-type') || 'image/jpeg';
  return { inlineData: { mimeType: mime, data: buf.toString('base64') } };
}
