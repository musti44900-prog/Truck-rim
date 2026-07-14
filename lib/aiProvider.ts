import { Rim, Truck, WheelDetection } from './types';

// Client-side caller for the AI image-editing pipeline. The real provider
// (Nano Banana / Seedream / fal.ai / Replicate / Stability) is invoked from
// the serverless route at /api/generate-preview so API keys never reach the
// browser. If no provider is configured server-side, the route signals 501
// and the client falls back to the local canvas compositor in `composite.ts`
// — that way demos always produce a result.

export interface GeneratePreviewInput {
  truckImageDataUrl: string;
  rim: Rim;
  truck?: Truck;
  detection: WheelDetection;
}

export interface GeneratePreviewResult {
  imageDataUrl: string;
  provider: string; // e.g. 'fal-flux-fill', 'replicate-flux-inpaint', 'mock-canvas'
  latencyMs: number;
}

// Thrown when the server-side verifier rejects the AI output (isolated rim,
// product shot, wrong framing, etc.). Carries a structured reason so the UI
// can show a real, user-readable error rather than silently falling back to
// the local canvas compositor.
export class AIVerificationError extends Error {
  code = 'VERIFICATION_FAILED' as const;
  reason: string;
  detail?: string;
  verdictCode?: string;
  rejectedImageDataUrl?: string;
  constructor(opts: { reason: string; detail?: string; verdictCode?: string; rejectedImageDataUrl?: string }) {
    super(opts.reason);
    this.reason = opts.reason;
    this.detail = opts.detail;
    this.verdictCode = opts.verdictCode;
    this.rejectedImageDataUrl = opts.rejectedImageDataUrl;
  }
}

// Thrown when the AI provider itself can't run — usually because the fal /
// Replicate / Gemini account is out of credit or has a bad key. Unlike
// transient 502s, this is a hard stop: retrying won't help, and falling
// back to the canvas compositor would hide the real cause from the
// operator. Carries the underlying provider message so the operator can
// see what's wrong without digging through server logs.
export class AIProviderUnavailableError extends Error {
  code: 'PROVIDER_BALANCE' | 'PROVIDER_AUTH';
  reason: string;
  detail?: string;
  providerMessage?: string;
  constructor(opts: {
    code: 'PROVIDER_BALANCE' | 'PROVIDER_AUTH';
    reason: string;
    detail?: string;
    providerMessage?: string;
  }) {
    super(opts.reason);
    this.code = opts.code;
    this.reason = opts.reason;
    this.detail = opts.detail;
    this.providerMessage = opts.providerMessage;
  }
}

export async function generatePreview(input: GeneratePreviewInput): Promise<GeneratePreviewResult> {
  // Production assets need an absolute URL for the model to fetch from. Local
  // `/rims/*.jpg` paths get resolved against the current origin.
  const rimImageUrl = absolutize(input.rim.imageUrl);

  const res = await fetch('/api/generate-preview', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      truckImage: input.truckImageDataUrl,
      rimImage: rimImageUrl,
      rimName: input.rim.name,
      rimBrand: input.rim.brand,
      truckLabel: input.truck
        ? `${input.truck.year} ${input.truck.make} ${input.truck.model}`
        : undefined,
      detection: input.detection,
    }),
  });

  if (res.status === 501) {
    // No provider configured — let the caller fall back locally.
    const err = new Error('NO_AI_PROVIDER');
    (err as Error & { code: string }).code = 'NO_AI_PROVIDER';
    throw err;
  }
  if (res.status === 422) {
    // Server-side verifier said the AI output is not usable. We do NOT fall
    // back to the canvas here — the user explicitly wants to see a real
    // failure reason in this case.
    const j = (await res.json().catch(() => ({}))) as {
      error?: string; detail?: string; code?: string; rejectedImageDataUrl?: string;
    };
    throw new AIVerificationError({
      reason: j.error || 'AI render failed quality check',
      detail: j.detail,
      verdictCode: j.code,
      rejectedImageDataUrl: j.rejectedImageDataUrl,
    });
  }
  if (res.status === 503) {
    // Provider account is out of balance or the API key is rejected. Surface
    // it as a hard, non-retryable error so the caller does not silently fall
    // through to the canvas compositor.
    const j = (await res.json().catch(() => ({}))) as {
      error?: string; detail?: string; code?: string; providerMessage?: string;
    };
    throw new AIProviderUnavailableError({
      code: j.code === 'PROVIDER_AUTH' ? 'PROVIDER_AUTH' : 'PROVIDER_BALANCE',
      reason: j.error || 'AI service is not available right now',
      detail: j.detail,
      providerMessage: j.providerMessage,
    });
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`AI provider failed (${res.status}): ${body.slice(0, 200)}`);
  }
  const json = (await res.json()) as GeneratePreviewResult;
  return json;
}

function absolutize(url: string): string {
  if (/^https?:/i.test(url) || url.startsWith('data:')) return url;
  if (typeof window === 'undefined') return url;
  return new URL(url, window.location.origin).toString();
}
