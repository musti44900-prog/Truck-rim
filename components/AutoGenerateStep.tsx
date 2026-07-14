'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '@/lib/store';
import { detectWheels } from '@/lib/wheelDetect';
import { AIProviderUnavailableError, AIVerificationError, generatePreview } from '@/lib/aiProvider';
import { compositeRimOnTruck, detectRimEllipse } from '@/lib/composite';
import { WheelDetection } from '@/lib/types';

interface Props {
  onBack: () => void;
  onNext: () => void;
  onChangeRim?: () => void;
  onChangePhoto?: () => void; // when verification rejects the render, let the user retake the truck photo
  onAdvanced?: () => void; // optional escape hatch into manual mode
}

type Stage = 'analyze' | 'detect' | 'apply' | 'generate' | 'done' | 'error';

// Human-readable reason derived from the raw provider error message. The
// transport throws strings like "AI provider failed (504): ... FUNCTION_INVOCATION_TIMEOUT"
// — we map those to a short label + the recommended next action so the user
// isn't stuck reading a stack trace.
function classifyError(message: string): { reason: string; detail: string } {
  const m = message.toLowerCase();
  // Provider balance / auth errors are surfaced verbatim from the route so
  // the operator (and a curious user) sees exactly why nothing is rendering.
  if (m.includes('provider_balance') || m.includes('exhausted balance')) {
    return {
      reason: 'AI rendering is paused',
      detail:
        "The AI service has run out of balance, so we can't generate a new preview right now. The site owner needs to top up at fal.ai/dashboard/billing — usually back online within a few minutes of a top-up.",
    };
  }
  if (m.includes('provider_auth')) {
    return {
      reason: 'AI service rejected our credentials',
      detail:
        'The AI provider rejected the API key. The site owner needs to refresh the key in Vercel before renders can resume.',
    };
  }
  if (m.includes('timeout') || m.includes('504') || m.includes('function_invocation_timeout')) {
    return {
      reason: 'AI service timed out',
      detail:
        'The render took longer than our 60-second budget. The AI provider is under load right now. We dropped a quick preview in for you — try again in a minute for a higher-quality result.',
    };
  }
  if (m.includes('502')) {
    return {
      reason: 'AI service is unavailable',
      detail: 'The provider returned an error. We rendered a quick preview locally so you can keep going.',
    };
  }
  if (m.includes('rate') || m.includes('429')) {
    return {
      reason: 'AI service is busy',
      detail: 'Too many renders right now. We dropped in a quick preview — please try again in a moment.',
    };
  }
  if (m.includes('no_ai_provider')) {
    return {
      reason: 'AI provider not configured',
      detail: 'Showing a local preview generated on-device.',
    };
  }
  return {
    reason: 'Render failed',
    detail: message,
  };
}

const STAGE_LABELS: Record<Stage, string> = {
  analyze: 'AI is analyzing your truck',
  detect: 'Detecting wheels',
  apply: 'Applying selected rims',
  generate: 'Generating preview',
  done: 'Preview ready',
  error: 'Something went wrong',
};

export default function AutoGenerateStep({ onBack, onNext, onChangeRim, onChangePhoto, onAdvanced }: Props) {
  const {
    uploadedImage,
    selectedRim,
    selectedTruck,
    setDetection,
    setPreviewImage,
    setWheelPositions,
  } = useStore();
  const [stage, setStage] = useState<Stage>('analyze');
  const [error, setError] = useState<string>();
  const [providerName, setProviderName] = useState<string>();
  const [elapsedMs, setElapsedMs] = useState(0);
  const [tipIdx, setTipIdx] = useState(0);
  // Current attempt number (1-based). The pipeline silently retries on any
  // AI failure (service errors AND verification rejections) up to MAX_ATTEMPTS
  // before falling back to a guaranteed-success path. We surface this number
  // so the wait screen can show "Retry 2 of 3…" instead of going dark.
  const [attempt, setAttempt] = useState(1);
  const [retrying, setRetrying] = useState(false);
  const ran = useRef(false);

  const classified = error ? classifyError(error) : null;

  // Rotating status messages personalised with the user's truck + rim, so the
  // 15-25 second wait feels like the AI is actually doing work on THEIR rig.
  const tips = useMemo(() => {
    const bolt = selectedTruck?.boltPattern ?? '6-lug';
    const rimName = selectedRim?.name ?? 'the selected rim';
    const finish = selectedRim?.specs?.split(',')[0]?.trim() ?? 'finish';
    const truckLabel = selectedTruck
      ? `${selectedTruck.make} ${selectedTruck.model}`
      : 'your truck';
    return [
      `Scanning ${truckLabel} for wheel positions…`,
      `Confirming bolt pattern (${bolt})…`,
      `Loading ${rimName} as design reference…`,
      `Aligning rim perspective to the front wheel…`,
      `Aligning rim perspective to the rear wheel…`,
      `Matching ${finish.toLowerCase()} to scene lighting…`,
      `Painting brake caliper shadow behind the spokes…`,
      `Adding ambient reflections on polished surfaces…`,
      `Rebuilding tire contact shadow on the ground…`,
      `Color-grading to match your photo…`,
      `Compositing the final frame…`,
    ];
  }, [selectedTruck, selectedRim]);

  useEffect(() => {
    if (ran.current) return;
    if (!uploadedImage || !selectedRim) return;
    ran.current = true;
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uploadedImage, selectedRim]);

  // Elapsed-time ticker drives the fake-realistic progress bar (0→90% over
  // ~22s, then jumps to 100% on stage === 'done').
  useEffect(() => {
    if (stage === 'done' || stage === 'error') return;
    const t = setInterval(() => setElapsedMs(e => e + 100), 100);
    return () => clearInterval(t);
  }, [stage]);

  // Tip rotation: cycle every 2.4s so users see ~9 messages per 22s wait.
  useEffect(() => {
    if (stage === 'done' || stage === 'error') return;
    const t = setInterval(() => setTipIdx(i => (i + 1) % tips.length), 2400);
    return () => clearInterval(t);
  }, [stage, tips.length]);

  // We retry the AI render this many times before giving up. The "must
  // always produce an image" contract means after the budget we fall back
  // to whatever we have: the best AI render (even if verification rejected
  // it) or the local canvas compositor as a last resort.
  const MAX_ATTEMPTS = 3;

  async function run() {
    try {
      setStage('analyze');
      await wait(350);

      setStage('detect');
      const detection = await detectWheels(uploadedImage!);
      setDetection(detection);

      setStage('apply');
      let imageDataUrl: string | null = null;
      let provider = 'canvas-fallback';
      let lastError: string | undefined;
      // If verification keeps rejecting AI renders, we still hold on to the
      // last AI output as a candidate fallback. Real AI output is usually
      // better than the canvas compositor even when our heuristics flag it.
      let lastRejectedAI: string | undefined;

      for (let i = 1; i <= MAX_ATTEMPTS; i++) {
        setAttempt(i);
        setRetrying(i > 1);
        try {
          const ai = await generatePreview({
            truckImageDataUrl: uploadedImage!,
            rim: selectedRim!,
            truck: selectedTruck,
            detection,
          });
          imageDataUrl = ai.imageDataUrl;
          provider = ai.provider;
          break;
        } catch (err) {
          const code = (err as Error & { code?: string }).code;
          // No provider configured (dev/demo): no point retrying, jump
          // straight to the canvas fallback.
          if (code === 'NO_AI_PROVIDER') {
            lastError = 'NO_AI_PROVIDER';
            break;
          }
          // Provider account is dead (no balance / bad key). Retrying just
          // burns time; surface the real reason to the user and skip the
          // canvas fallback — canvas output is so much worse than a real
          // render that hiding the cause makes the app look broken.
          if (err instanceof AIProviderUnavailableError) {
            throw err;
          }
          if (err instanceof AIVerificationError && err.rejectedImageDataUrl) {
            lastRejectedAI = err.rejectedImageDataUrl;
          }
          lastError = err instanceof Error ? err.message : 'Unknown';
          if (i < MAX_ATTEMPTS) {
            // Minimal cooldown so a transient rate-limit / cold-start has a
            // beat to recover. Used to be 1500 ms; verification rejections
            // don't need a long backoff and the shorter wait shaves ~1.2s
            // off every retry path.
            await wait(300);
          }
        }
      }

      // Budget exhausted. Keep the contract: ALWAYS hand the user a result.
      if (!imageDataUrl) {
        if (lastRejectedAI) {
          // Verification kept flagging but the AI did produce something. Use
          // its last attempt — heuristic false-positives are real and the
          // user explicitly wants a render over an error.
          imageDataUrl = lastRejectedAI;
          provider = 'fal-unverified';
        } else {
          // Pure AI failure (service down, network) — synthesize from canvas
          // so we still deliver an image.
          try {
            imageDataUrl = await localCanvasFallback(uploadedImage!, selectedRim!.imageUrl, detection);
            provider = 'canvas-fallback';
          } catch (e) {
            throw new Error(
              `All renders failed: ${lastError ?? (e instanceof Error ? e.message : 'unknown')}`
            );
          }
        }
      }

      setRetrying(false);
      setStage('generate');
      setProviderName(provider);
      setPreviewImage(imageDataUrl);
      setWheelPositions({
        frontWheel: toWheel(detection.front),
        rearWheel: toWheel(detection.rear),
        tireRatio: 0.78,
      });

      setStage('done');
      await wait(400);
      onNext();
    } catch (err) {
      // Prefix the structured code so classifyError can switch on it without
      // depending on the human-readable message.
      if (err instanceof AIProviderUnavailableError) {
        setError(`${err.code}: ${err.detail || err.reason}`);
      } else {
        setError(err instanceof Error ? err.message : 'Unknown error');
      }
      setStage('error');
    }
  }

  if (!uploadedImage || !selectedRim) {
    return (
      <div className="text-center py-12">
        <p className="text-zinc-400">Missing truck photo or rim selection.</p>
        <button onClick={onBack} className="btn-secondary mt-4">← Back</button>
      </div>
    );
  }

  const order: Stage[] = ['analyze', 'detect', 'apply', 'generate'];
  const currentIdx = stage === 'done' ? order.length : order.indexOf(stage);

  // Fake-realistic progress: 0→90% over ~22s linearly, snap to 100% on done.
  const progress = stage === 'done'
    ? 100
    : stage === 'error'
    ? Math.min(90, (elapsedMs / 22000) * 90)
    : Math.min(90, (elapsedMs / 22000) * 90);

  const truckLabel = selectedTruck
    ? `${selectedTruck.make} ${selectedTruck.model}`
    : 'your truck';

  return (
    <div className="max-w-3xl mx-auto">
      <p className="eyebrow mb-2">Step 4 of 4</p>
      <h2 className="text-4xl sm:text-5xl font-black tracking-tight leading-[1.05] mb-3">
        Mounting Your Rims
      </h2>
      <p className="text-[color:var(--muted)] text-sm mb-8 max-w-2xl">
        Our AI is dropping{' '}
        <span className="text-[color:var(--foreground)] font-semibold">{selectedRim.name}</span>{' '}
        onto your{' '}
        <span className="text-[color:var(--foreground)] font-semibold">{truckLabel}</span>.
      </p>

      {/* Hero render surface — lime CT-scan aesthetic. Center shows the live
          progress percentage framed by viewfinder corner brackets; the
          spinning rim image was removed because, isolated from any wheel
          context, it read as a decorative graphic instead of progress. */}
      <div className="relative overflow-hidden rounded-2xl border border-line bg-black aspect-[16/10]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={uploadedImage}
          alt=""
          className="absolute inset-0 w-full h-full object-cover grayscale brightness-[0.45] saturate-50"
        />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_40%,rgba(0,0,0,0.7)_100%)]" />
        <div className="absolute inset-0 opacity-25 bg-[radial-gradient(circle,rgba(212,245,77,0.5)_1px,transparent_1px)] [background-size:22px_22px]" />
        <div className="pointer-events-none absolute inset-x-0 animate-scan">
          <div className="h-[2px] w-full bg-gradient-to-r from-transparent via-[#d4f54d] to-transparent shadow-[0_0_24px_4px_rgba(212,245,77,0.55)]" />
        </div>

        {/* Center HUD: corner brackets framing the live percentage. */}
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="relative" style={{ width: 220, height: 140 }}>
            <Bracket pos="tl" />
            <Bracket pos="tr" />
            <Bracket pos="bl" />
            <Bracket pos="br" />
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <div
                className="leading-none"
                style={{
                  fontFamily: 'var(--font-bebas), Bebas Neue, sans-serif',
                  fontSize: 84,
                  letterSpacing: '0.02em',
                  color: 'var(--accent)',
                  textShadow: '0 0 24px rgba(212,245,77,0.45)',
                }}
              >
                {Math.round(progress)}
                <span style={{ fontSize: 40, marginLeft: 4 }}>%</span>
              </div>
              <p
                className="text-[10px] uppercase tracking-[0.3em] mt-1"
                style={{ color: 'var(--accent)' }}
              >
                {stage === 'done' ? 'Complete' : 'Processing'}
              </p>
            </div>
          </div>
        </div>

        <div className="absolute bottom-3 left-4 flex items-center gap-2 text-[10px] uppercase tracking-[0.25em] font-mono" style={{ color: 'var(--accent)' }}>
          <span className="w-2 h-2 rounded-full animate-pulse" style={{ background: 'var(--accent)' }} />
          Live render
        </div>
        <div className="absolute top-3 right-4 text-[10px] uppercase tracking-[0.2em] text-[color:var(--muted)] font-mono">
          {selectedRim.brand} · {selectedRim.size}
        </div>
      </div>

      {/* Progress bar */}
      <div className="mt-6 h-[3px] bg-line rounded-full overflow-hidden">
        <div
          className="h-full transition-all duration-200 ease-out"
          style={{ width: `${progress}%`, background: 'var(--accent)' }}
        />
      </div>

      {/* Rotating tip line, with a "retrying" override so the user knows we
          re-rolled the AI render because the first attempt didn't pass
          quality. The pipeline does this automatically (no error screen) to
          guarantee a result; this line is the only visible signal. */}
      <div className="mt-4 min-h-[1.5rem] font-mono text-sm">
        {stage === 'error' ? (
          <span className="text-[color:var(--danger)]">▸ Render failed.</span>
        ) : stage === 'done' ? (
          <span style={{ color: 'var(--accent)' }}>▸ Preview ready.</span>
        ) : retrying ? (
          <span style={{ color: 'var(--accent)' }}>
            ▸ First render didn&apos;t pass quality — re-rolling (attempt {attempt} of {MAX_ATTEMPTS})…
          </span>
        ) : (
          <span key={tipIdx} className="animate-tip-in text-[color:var(--muted)]">
            <span style={{ color: 'var(--accent)' }}>▸ </span>
            {tips[tipIdx % tips.length]}
          </span>
        )}
      </div>

      {/* Compact stage indicators */}
      <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs">
        {order.map((s, i) => {
          const done = i < currentIdx;
          const active = i === currentIdx && stage !== 'error';
          return (
            <div key={s} className="flex items-center gap-1.5">
              <span
                className={`w-1.5 h-1.5 rounded-full ${active ? 'animate-pulse' : ''}`}
                style={{
                  background: done || active ? 'var(--accent)' : '#333',
                }}
              />
              <span className={done ? 'text-[color:var(--muted)]' : active ? 'text-[color:var(--foreground)]' : 'text-[color:var(--muted-2)]'}>
                {STAGE_LABELS[s]}
              </span>
            </div>
          );
        })}
      </div>

      {providerName && stage === 'done' && (
        <p className="mt-3 eyebrow">Engine: {providerName}</p>
      )}

      {/* Generic error panel. The auto-retry loop in run() exhausts AI
          attempts and falls back to canvas, so this only shows up when the
          whole pipeline (AI + canvas) failed — truly unrecoverable. */}
      {stage === 'error' && classified && (
        <div
          className="mt-5 p-4 rounded-xl text-sm"
          style={{
            background: 'rgba(255, 86, 86, 0.08)',
            border: '1px solid rgba(255, 86, 86, 0.28)',
          }}
        >
          <p className="font-semibold mb-1" style={{ color: 'var(--danger)' }}>
            {classified.reason}
          </p>
          <p className="text-xs mb-3" style={{ color: 'rgba(255, 200, 200, 0.85)' }}>
            {classified.detail}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => {
                ran.current = false;
                setError(undefined);
                setElapsedMs(0);
                setStage('analyze');
                run();
              }}
              className="px-4 py-2 rounded-lg text-xs font-semibold tracking-[0.16em] uppercase"
              style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}
            >
              Try again
            </button>
            {onChangeRim && (
              <button
                onClick={onChangeRim}
                className="px-4 py-2 rounded-lg text-xs font-semibold tracking-[0.16em] uppercase"
                style={{ background: '#252525', color: '#f0f0f0' }}
              >
                Pick a different rim
              </button>
            )}
            {onChangePhoto && (
              <button
                onClick={onChangePhoto}
                className="px-4 py-2 rounded-lg text-xs font-semibold tracking-[0.16em] uppercase"
                style={{ background: '#252525', color: '#f0f0f0' }}
              >
                Use a different photo
              </button>
            )}
            <button
              onClick={onBack}
              className="px-4 py-2 rounded-lg text-xs font-semibold tracking-[0.16em] uppercase"
              style={{ background: 'transparent', color: '#888', border: '1px solid #2a2a2a' }}
            >
              Back
            </button>
          </div>
        </div>
      )}

      {stage !== 'error' && (
        <div className="flex items-center justify-between mt-8">
          <button onClick={onBack} className="btn-secondary">Back</button>
          {onAdvanced && (
            <button onClick={onAdvanced} className="text-xs text-[color:var(--muted-2)] hover:text-[color:var(--foreground)]">
              Advanced: place wheels manually
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function wait(ms: number) {
  return new Promise(r => setTimeout(r, ms));
}

// Viewfinder corner bracket. Four of these frame the HUD percentage to give a
// targeting-reticle feel that fits the "scanning" metaphor.
function Bracket({ pos }: { pos: 'tl' | 'tr' | 'bl' | 'br' }) {
  const sides: Record<typeof pos, React.CSSProperties> = {
    tl: { top: 0, left: 0, borderTop: '2px solid var(--accent)', borderLeft: '2px solid var(--accent)' },
    tr: { top: 0, right: 0, borderTop: '2px solid var(--accent)', borderRight: '2px solid var(--accent)' },
    bl: { bottom: 0, left: 0, borderBottom: '2px solid var(--accent)', borderLeft: '2px solid var(--accent)' },
    br: { bottom: 0, right: 0, borderBottom: '2px solid var(--accent)', borderRight: '2px solid var(--accent)' },
  };
  return <span className="absolute" style={{ width: 18, height: 18, ...sides[pos] }} />;
}

function toWheel(d: WheelDetection['front']) {
  return { x: d.cx, y: d.cy, rx: d.rx, ry: d.ry, rotation: d.rotation ?? 0 };
}

async function localCanvasFallback(
  truckImage: string,
  rimImage: string,
  detection: WheelDetection
): Promise<string> {
  const rimCrop = await detectRimEllipse(rimImage).catch(() => undefined);
  return compositeRimOnTruck(truckImage, rimImage, {
    frontWheel: toWheel(detection.front),
    rearWheel: toWheel(detection.rear),
    tireRatio: 0.78,
    rimCrop,
  });
}
