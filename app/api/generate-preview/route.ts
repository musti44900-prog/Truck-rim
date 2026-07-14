import { NextRequest, NextResponse } from 'next/server';
import { pickProvider, ProviderRequest } from './providers';
import { verifyOutput } from './verify';

// Serverless endpoint that hides API keys for whichever image-editing model is
// configured (fal.ai / Replicate / Google Gemini "Nano Banana" / ByteDance
// Seedream / Stability). The client posts the truck photo, rim photo URL, and
// the detected wheel mask. We pass everything to the active provider and
// return the final composited image as a data URL.
//
// Configure ONE of the following on the server (Vercel project settings):
//   FAL_KEY              -> fal.ai (recommended; supports flux inpainting)
//   REPLICATE_API_TOKEN  -> Replicate
//   GEMINI_API_KEY       -> Google Gemini image editing ("Nano Banana")
//   SEEDREAM_API_KEY     -> ByteDance Seedream (via partner endpoint)
//
// If none are set we return 501 and the client falls back to its built-in
// canvas compositor — keeps demos working without external dependencies.

export const runtime = 'nodejs';
// nano-banana-pro routinely takes 45-90s end-to-end. The 60s default was the
// source of the 504 FUNCTION_INVOCATION_TIMEOUT errors users were hitting.
// Pro / Enterprise Vercel plans honor up to 300s; Hobby caps at 60 silently
// and the client already falls back to the local canvas compositor when the
// route times out, so bumping this never makes things worse.
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  let body: ProviderRequest;
  try {
    body = (await req.json()) as ProviderRequest;
  } catch {
    return NextResponse.json({ error: 'invalid json' }, { status: 400 });
  }

  if (!body?.truckImage || !body?.rimImage || !body?.detection) {
    return NextResponse.json({ error: 'missing fields' }, { status: 400 });
  }

  const provider = pickProvider();
  if (!provider) {
    return NextResponse.json(
      { error: 'no AI provider configured', hint: 'Set FAL_KEY or REPLICATE_API_TOKEN' },
      { status: 501 }
    );
  }

  const started = Date.now();
  let imageDataUrl: string;
  try {
    imageDataUrl = await provider.generate(body);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'provider error';
    // Distinguish provider-account-level failures (no balance, bad key,
    // disabled account) from transient errors. These are NOT retryable and
    // the client must not silently fall back to the canvas compositor —
    // canvas output is so much worse than a real render that hiding the
    // root cause makes the app look broken instead of unfunded.
    const lower = message.toLowerCase();
    const isAuth = /\b(401|403)\b/.test(message);
    const isBalance = lower.includes('exhausted balance') || lower.includes('insufficient') || lower.includes('quota');
    if (isAuth || isBalance) {
      return NextResponse.json(
        {
          error: 'AI service is not available right now',
          code: isBalance ? 'PROVIDER_BALANCE' : 'PROVIDER_AUTH',
          detail: isBalance
            ? "The AI rendering service has run out of balance. Top up at fal.ai/dashboard/billing to resume generating previews."
            : "The AI service rejected our credentials. The site owner needs to refresh the API key in Vercel.",
          provider: provider.name,
          providerMessage: message,
        },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: message, provider: provider.name }, { status: 502 });
  }

  // Post-generation sanity check. Catches isolated-rim / product-shot /
  // changed-framing outputs and surfaces them to the client as a real,
  // user-actionable error instead of letting bad renders silently through.
  // Disable in an emergency with AI_VERIFY=0.
  if (process.env.AI_VERIFY !== '0') {
    const verdict = await verifyOutput(body.truckImage, imageDataUrl).catch(() => null);
    if (verdict && !verdict.ok) {
      return NextResponse.json(
        {
          error: verdict.reason,
          code: verdict.code,
          detail: verdict.detail,
          provider: provider.name,
          metrics: verdict.metrics,
          // The bad image is included so the client can offer a "show me
          // what the AI produced anyway" escape hatch.
          rejectedImageDataUrl: imageDataUrl,
        },
        { status: 422 }
      );
    }
  }

  return NextResponse.json({
    imageDataUrl,
    provider: provider.name,
    latencyMs: Date.now() - started,
  });
}
