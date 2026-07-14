'use client';

import { useEffect, useRef, useState } from 'react';
import { useStore } from '@/lib/store';
import { compositeRimOnTruck, detectRimEllipse } from '@/lib/composite';
import { RimCrop, WheelPosition } from '@/lib/types';

interface Props {
  onBack: () => void;
  onNext: () => void;
}

type Marker = 'front' | 'rear';

export default function WheelPlacementStep({ onBack, onNext }: Props) {
  const {
    uploadedImage,
    selectedRim,
    wheelPositions,
    setWheelPositions,
    setPreviewImage,
  } = useStore();
  const imgRef = useRef<HTMLImageElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [natural, setNatural] = useState({ w: 0, h: 0 });
  const [displayed, setDisplayed] = useState({ w: 0, h: 0 });
  const [front, setFront] = useState<WheelPosition | undefined>(wheelPositions?.frontWheel);
  const [rear, setRear] = useState<WheelPosition | undefined>(wheelPositions?.rearWheel);
  const [tireRatio, setTireRatio] = useState<number>(wheelPositions?.tireRatio ?? 0.78);
  const [rimCrop, setRimCrop] = useState<RimCrop | undefined>(wheelPositions?.rimCrop);
  const [rimImgSize, setRimImgSize] = useState({ w: 0, h: 0 });
  const [active, setActive] = useState<Marker>('front');
  const [dragging, setDragging] = useState<Marker | null>(null);
  const [error, setError] = useState<string>();
  const [livePreview, setLivePreview] = useState<string | undefined>();
  const [rendering, setRendering] = useState(false);

  // Compute displayed image size
  useEffect(() => {
    const update = () => {
      if (imgRef.current) {
        setDisplayed({
          w: imgRef.current.clientWidth,
          h: imgRef.current.clientHeight,
        });
      }
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [natural]);

  // Load the rim product image once to learn its natural size, then auto-detect
  // a sensible crop ellipse (bbox of the rim against its background). The user
  // can fine-tune afterwards; for face-on shots this is usually pixel-perfect.
  useEffect(() => {
    if (!selectedRim) return;
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = async () => {
      if (cancelled) return;
      setRimImgSize({ w: img.naturalWidth, h: img.naturalHeight });
      if (wheelPositions?.rimCrop) return; // keep user's prior crop
      try {
        const detected = await detectRimEllipse(selectedRim.imageUrl);
        if (!cancelled) setRimCrop(detected);
      } catch {
        if (!cancelled) {
          const r = Math.min(img.naturalWidth, img.naturalHeight) * 0.45;
          setRimCrop({
            cx: img.naturalWidth / 2,
            cy: img.naturalHeight / 2,
            rx: r,
            ry: r,
            rotation: 0,
          });
        }
      }
    };
    img.src = selectedRim.imageUrl;
    return () => {
      cancelled = true;
    };
  }, [selectedRim, wheelPositions?.rimCrop]);

  // Live preview: re-composite the rim onto the truck whenever the user adjusts
  // any marker, ellipse, rotation, tire ratio or rim crop. Debounced so we
  // don't run the full pipeline on every pixel of slider travel.
  useEffect(() => {
    if (!uploadedImage || !selectedRim || !front || !rear) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setRendering(true);
      try {
        const result = await compositeRimOnTruck(uploadedImage, selectedRim.imageUrl, {
          frontWheel: front,
          rearWheel: rear,
          tireRatio,
          rimCrop,
        });
        if (!cancelled) setLivePreview(result);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Preview failed.');
      } finally {
        if (!cancelled) setRendering(false);
      }
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [uploadedImage, selectedRim, front, rear, tireRatio, rimCrop]);

  if (!uploadedImage || !selectedRim) {
    return (
      <div className="text-center py-12">
        <p className="text-zinc-400">Missing image or rim.</p>
        <button onClick={onBack} className="btn-secondary mt-4">← Back</button>
      </div>
    );
  }

  // Convert click point to natural image coords
  const toNatural = (clientX: number, clientY: number): { x: number; y: number } | null => {
    if (!imgRef.current) return null;
    const rect = imgRef.current.getBoundingClientRect();
    const px = (clientX - rect.left) / rect.width;
    const py = (clientY - rect.top) / rect.height;
    return { x: px * natural.w, y: py * natural.h };
  };

  const handleImgClick = (e: React.MouseEvent) => {
    if (dragging) return;
    const pt = toNatural(e.clientX, e.clientY);
    if (!pt) return;
    const defaultRadius = Math.min(natural.w, natural.h) * 0.08;
    if (active === 'front') {
      setFront({
        x: pt.x,
        y: pt.y,
        rx: front?.rx ?? defaultRadius,
        ry: front?.ry ?? defaultRadius,
        rotation: front?.rotation ?? 0,
      });
      setActive('rear');
    } else {
      setRear({
        x: pt.x,
        y: pt.y,
        rx: rear?.rx ?? defaultRadius,
        ry: rear?.ry ?? defaultRadius,
        rotation: rear?.rotation ?? 0,
      });
    }
  };

  const handleMove = (e: React.MouseEvent) => {
    if (!dragging) return;
    const pt = toNatural(e.clientX, e.clientY);
    if (!pt) return;
    if (dragging === 'front' && front) setFront({ ...front, x: pt.x, y: pt.y });
    if (dragging === 'rear' && rear) setRear({ ...rear, x: pt.x, y: pt.y });
  };

  const setAxis = (marker: Marker, axis: 'rx' | 'ry', v: number) => {
    if (marker === 'front' && front) setFront({ ...front, [axis]: v });
    if (marker === 'rear' && rear) setRear({ ...rear, [axis]: v });
  };

  const setRotation = (marker: Marker, v: number) => {
    if (marker === 'front' && front) setFront({ ...front, rotation: v });
    if (marker === 'rear' && rear) setRear({ ...rear, rotation: v });
  };

  const handleContinue = async () => {
    if (!front || !rear) {
      setError('Please mark both the front and rear wheel centers on the photo.');
      return;
    }
    setError(undefined);
    const config = { frontWheel: front, rearWheel: rear, tireRatio, rimCrop };
    setWheelPositions(config);
    // Prefer the already-rendered live preview; fall back to a fresh render if
    // the user clicks Continue before the debounced effect has produced one.
    if (livePreview) {
      setPreviewImage(livePreview);
      onNext();
      return;
    }
    setRendering(true);
    try {
      const result = await compositeRimOnTruck(uploadedImage, selectedRim.imageUrl, config);
      setPreviewImage(result);
      onNext();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Preview generation failed.');
    } finally {
      setRendering(false);
    }
  };

  const scaleX = displayed.w / (natural.w || 1);
  const scaleY = displayed.h / (natural.h || 1);

  return (
    <div>
      <h2 className="text-3xl font-bold mb-2">Place your rim — live.</h2>
      <p className="text-zinc-400 mb-6">
        Click the <span className="text-orange-400 font-semibold">front wheel</span> center, then
        the <span className="text-orange-400 font-semibold">rear wheel</span> center. On the right,
        drag the orange ellipse on the rim photo so it traces <em>only</em> the metal front face
        &mdash; the visible barrel/side of a 3/4-angle product shot gets cut away and the ellipse
        is unwarped to a face-on circle before landing on the wheels. Every slider updates the
        preview instantly.
      </p>

      <div className="grid lg:grid-cols-[1fr_280px] gap-6">
        <div
          ref={containerRef}
          className="card relative select-none"
          onMouseMove={handleMove}
          onMouseUp={() => setDragging(null)}
          onMouseLeave={() => setDragging(null)}
        >
          <div className="relative inline-block w-full">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={imgRef}
              src={livePreview ?? uploadedImage}
              alt="Truck"
              className="w-full rounded-lg cursor-crosshair"
              onLoad={e => {
                const t = e.currentTarget;
                // Only seed natural dims from the original upload; swapping in
                // the live preview later keeps the same dimensions.
                if (natural.w === 0 || natural.h === 0) {
                  setNatural({ w: t.naturalWidth, h: t.naturalHeight });
                }
                setDisplayed({ w: t.clientWidth, h: t.clientHeight });
              }}
              onClick={handleImgClick}
              draggable={false}
            />
            {rendering && (
              <div className="absolute top-2 right-2 text-[10px] uppercase tracking-wider bg-black/60 text-orange-300 px-2 py-1 rounded">
                rendering…
              </div>
            )}
            {front && (
              <WheelMarker
                label="Front"
                wheel={front}
                tireRatio={tireRatio}
                scaleX={scaleX}
                scaleY={scaleY}
                onMouseDown={() => setDragging('front')}
                color="#f97316"
              />
            )}
            {rear && (
              <WheelMarker
                label="Rear"
                wheel={rear}
                tireRatio={tireRatio}
                scaleX={scaleX}
                scaleY={scaleY}
                onMouseDown={() => setDragging('rear')}
                color="#3b82f6"
              />
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div className="card">
            <p className="text-sm font-semibold mb-3">Next click: {active === 'front' ? 'Front wheel' : 'Rear wheel'}</p>
            <div className="space-y-4">
              <EllipseControl
                label="Front wheel"
                wheel={front}
                onChange={(axis, v) => setAxis('front', axis, v)}
                onRotate={v => setRotation('front', v)}
                max={natural.w * 0.25}
              />
              <EllipseControl
                label="Rear wheel"
                wheel={rear}
                onChange={(axis, v) => setAxis('rear', axis, v)}
                onRotate={v => setRotation('rear', v)}
                max={natural.w * 0.25}
              />
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Tire thickness <span className="text-zinc-500">({Math.round((1 - tireRatio) * 100)}% of wheel)</span>
                </label>
                <input
                  type="range"
                  min={0.5}
                  max={1}
                  step={0.01}
                  value={tireRatio}
                  onChange={e => setTireRatio(Number(e.target.value))}
                  className="w-full accent-orange-500"
                />
                <p className="text-[10px] text-zinc-500 mt-1">
                  Slide so the rim fills only the inner metal part of the wheel, leaving your real tire around it.
                </p>
              </div>
            </div>
            <button
              onClick={() => {
                setFront(undefined);
                setRear(undefined);
                setActive('front');
              }}
              className="text-xs text-zinc-400 hover:text-white mt-4"
            >
              Reset markers
            </button>
          </div>

          <div className="card">
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-semibold">Crop the rim face</p>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const detected = await detectRimEllipse(selectedRim.imageUrl);
                    setRimCrop(detected);
                  } catch {
                    /* keep current */
                  }
                }}
                className="text-[10px] px-2 py-0.5 rounded bg-orange-500/20 text-orange-300 hover:bg-orange-500/30"
              >
                Auto-detect
              </button>
            </div>
            <p className="text-[10px] text-zinc-500 mb-3">
              We auto-trace the rim&apos;s outline. For a face-on photo it&apos;s usually
              perfect &mdash; just continue. Otherwise <span className="text-orange-300 font-semibold">draw around the rim like a pen</span>:
              hold the mouse down and trace the metal front face. We fit the best
              ellipse to your stroke, cut away the barrel/side, and unwarp it to a
              face-on circle. Sliders or Auto-detect for fine-tuning.
            </p>
            <RimCropper
              src={selectedRim.imageUrl}
              natural={rimImgSize}
              crop={rimCrop}
              onChange={setRimCrop}
            />
            {rimCrop && rimImgSize.w > 0 && (
              <div className="mt-3 space-y-2">
                <label className="block text-[10px] text-zinc-500 mb-0.5">Width</label>
                <input
                  type="range"
                  min={10}
                  max={Math.max(rimImgSize.w, rimImgSize.h)}
                  value={rimCrop.rx}
                  onChange={e => setRimCrop({ ...rimCrop, rx: Number(e.target.value) })}
                  className="w-full accent-orange-500"
                />
                <label className="block text-[10px] text-zinc-500 mb-0.5">Height</label>
                <input
                  type="range"
                  min={10}
                  max={Math.max(rimImgSize.w, rimImgSize.h)}
                  value={rimCrop.ry}
                  onChange={e => setRimCrop({ ...rimCrop, ry: Number(e.target.value) })}
                  className="w-full accent-orange-500"
                />
                <div className="flex items-center justify-between">
                  <label className="text-[10px] text-zinc-500">Tilt</label>
                  <span className="text-[10px] text-zinc-500">{rimCrop.rotation ?? 0}&deg;</span>
                </div>
                <input
                  type="range"
                  min={-90}
                  max={90}
                  step={1}
                  value={rimCrop.rotation ?? 0}
                  onChange={e => setRimCrop({ ...rimCrop, rotation: Number(e.target.value) })}
                  className="w-full accent-orange-500"
                />
              </div>
            )}
          </div>

          <div className="card">
            <p className="text-sm font-semibold mb-2">Selected rim</p>
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={selectedRim.imageUrl} alt={selectedRim.name} className="w-16 h-16 object-contain bg-zinc-950 rounded" />
              <div className="text-sm">
                <p className="font-semibold">{selectedRim.name}</p>
                <p className="text-zinc-400 text-xs">{selectedRim.brand}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {error && <p className="mt-4 text-red-400 text-sm">{error}</p>}

      <div className="flex justify-between mt-6">
        <button onClick={onBack} className="btn-secondary" disabled={rendering}>← Back</button>
        <button onClick={handleContinue} className="btn-primary" disabled={!front || !rear || rendering}>
          {rendering ? 'Rendering…' : 'Continue →'}
        </button>
      </div>
    </div>
  );
}

function WheelMarker({
  label,
  wheel,
  tireRatio,
  scaleX,
  scaleY,
  onMouseDown,
  color,
}: {
  label: string;
  wheel: WheelPosition;
  tireRatio: number;
  scaleX: number;
  scaleY: number;
  onMouseDown: () => void;
  color: string;
}) {
  const left = wheel.x * scaleX;
  const top = wheel.y * scaleY;
  const w = wheel.rx * 2 * scaleX;
  const h = wheel.ry * 2 * scaleY;
  const innerW = w * tireRatio;
  const innerH = h * tireRatio;
  return (
    <div
      onMouseDown={e => {
        e.stopPropagation();
        onMouseDown();
      }}
      onClick={e => e.stopPropagation()}
      className="absolute -translate-x-1/2 -translate-y-1/2 cursor-grab active:cursor-grabbing"
      style={{ left, top, width: w, height: h }}
    >
      <div
        className="absolute inset-0 rounded-full border-2"
        style={{ borderColor: color, boxShadow: `0 0 0 2px rgba(0,0,0,0.5) inset` }}
      />
      <div
        className="absolute rounded-full border border-dashed pointer-events-none"
        style={{
          width: innerW,
          height: innerH,
          left: '50%',
          top: '50%',
          transform: 'translate(-50%, -50%)',
          borderColor: color,
          opacity: 0.7,
        }}
      />
      {/* Rotation indicator: line from center toward the rim's 12 o'clock */}
      <div
        className="absolute pointer-events-none"
        style={{
          left: '50%',
          top: '50%',
          width: 2,
          height: innerH / 2,
          background: color,
          transformOrigin: '50% 100%',
          transform: `translate(-50%, -100%) rotate(${wheel.rotation ?? 0}deg)`,
          opacity: 0.9,
        }}
      />
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="w-2 h-2 rounded-full" style={{ background: color }} />
      </div>
      <div
        className="absolute -top-6 left-1/2 -translate-x-1/2 text-xs font-semibold px-1.5 py-0.5 rounded"
        style={{ background: color, color: 'white' }}
      >
        {label}
      </div>
    </div>
  );
}

function EllipseControl({
  label,
  wheel,
  onChange,
  onRotate,
  max,
}: {
  label: string;
  wheel?: WheelPosition;
  onChange: (axis: 'rx' | 'ry', v: number) => void;
  onRotate: (v: number) => void;
  max: number;
}) {
  if (!wheel) return <p className="text-xs text-zinc-500">{label}: not set</p>;
  const upper = Math.max(50, max);
  const rot = wheel.rotation ?? 0;
  return (
    <div>
      <p className="text-xs text-zinc-300 font-semibold mb-1">{label}</p>
      <label className="block text-[10px] text-zinc-500 mb-0.5">Width</label>
      <input
        type="range"
        min={10}
        max={upper}
        value={wheel.rx}
        onChange={e => onChange('rx', Number(e.target.value))}
        className="w-full accent-orange-500"
      />
      <label className="block text-[10px] text-zinc-500 mt-1 mb-0.5">Height</label>
      <input
        type="range"
        min={10}
        max={upper}
        value={wheel.ry}
        onChange={e => onChange('ry', Number(e.target.value))}
        className="w-full accent-orange-500"
      />
      <div className="flex items-center justify-between mt-1 mb-0.5">
        <label className="text-[10px] text-zinc-500">Rim rotation</label>
        <button
          type="button"
          onClick={() => onRotate(0)}
          className="text-[10px] text-zinc-500 hover:text-white"
        >
          reset
        </button>
      </div>
      <input
        type="range"
        min={-180}
        max={180}
        step={1}
        value={rot}
        onChange={e => onRotate(Number(e.target.value))}
        className="w-full accent-orange-500"
      />
      <p className="text-[10px] text-zinc-500 mt-0.5">{rot}&deg;</p>
    </div>
  );
}


// Interactive elliptical crop over the rim product photo. The user holds down
// the mouse and traces the rim outline like sketching with a pen; on release
// we PCA-fit a tilted ellipse to the stroke. The stroke stays visible while
// drawing so it feels like ink on paper.
function RimCropper({
  src,
  natural,
  crop,
  onChange,
}: {
  src: string;
  natural: { w: number; h: number };
  crop: RimCrop | undefined;
  onChange: (c: RimCrop) => void;
}) {
  const imgRef = useRef<HTMLImageElement>(null);
  const [displayed, setDisplayed] = useState({ w: 0, h: 0 });
  const [path, setPath] = useState<{ x: number; y: number }[] | null>(null);

  const toNatural = (clientX: number, clientY: number) => {
    if (!imgRef.current) return null;
    const rect = imgRef.current.getBoundingClientRect();
    const px = (clientX - rect.left) / rect.width;
    const py = (clientY - rect.top) / rect.height;
    return {
      x: Math.max(0, Math.min(natural.w, px * natural.w)),
      y: Math.max(0, Math.min(natural.h, py * natural.h)),
    };
  };

  const startPath = (clientX: number, clientY: number) => {
    const pt = toNatural(clientX, clientY);
    if (!pt) return;
    setPath([pt]);
  };

  const extendPath = (clientX: number, clientY: number) => {
    const pt = toNatural(clientX, clientY);
    if (!pt) return;
    setPath(prev => {
      if (!prev) return null;
      const last = prev[prev.length - 1];
      // Throttle by distance so we don't re-render on every sub-pixel motion.
      if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < Math.max(1, natural.w * 0.003)) {
        return prev;
      }
      return [...prev, pt];
    });
  };

  const endPath = () => {
    setPath(prev => {
      if (prev && prev.length >= 5) {
        const fitted = fitEllipseToPath(prev);
        if (fitted) onChange(fitted);
      }
      return null;
    });
  };

  const scaleX = displayed.w / (natural.w || 1);
  const scaleY = displayed.h / (natural.h || 1);

  return (
    <div
      className="relative inline-block w-full select-none"
      onMouseMove={e => extendPath(e.clientX, e.clientY)}
      onMouseUp={endPath}
      onMouseLeave={endPath}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={imgRef}
        src={src}
        alt="Rim"
        draggable={false}
        className="w-full bg-zinc-950 rounded cursor-crosshair"
        onLoad={e => {
          setDisplayed({ w: e.currentTarget.clientWidth, h: e.currentTarget.clientHeight });
        }}
        onMouseDown={e => startPath(e.clientX, e.clientY)}
      />
      {crop && !path && (
        <div
          className="absolute pointer-events-none rounded-full"
          style={{
            left: crop.cx * scaleX,
            top: crop.cy * scaleY,
            width: crop.rx * 2 * scaleX,
            height: crop.ry * 2 * scaleY,
            transform: `translate(-50%, -50%) rotate(${crop.rotation ?? 0}deg)`,
            border: '2px solid #fb923c',
            boxShadow: '0 0 0 1px rgba(0,0,0,0.6), inset 0 0 0 1px rgba(0,0,0,0.6)',
          }}
        />
      )}
      {path && path.length > 1 && natural.w > 0 && (
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none"
          viewBox={`0 0 ${natural.w} ${natural.h}`}
          preserveAspectRatio="none"
        >
          <polyline
            points={path.map(p => `${p.x},${p.y}`).join(' ')}
            stroke="#fb923c"
            strokeWidth={Math.max(2, natural.w * 0.005)}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}
    </div>
  );
}

// Fits a tilted ellipse to a freehand stroke via PCA on the point cloud. The
// centroid becomes the ellipse center, the principal axes give the rotation,
// and the maximum projection on each axis sets the radii so the ellipse
// contains the entire stroke instead of just one standard deviation.
function fitEllipseToPath(points: { x: number; y: number }[]): RimCrop | null {
  if (points.length < 3) return null;
  let cx = 0;
  let cy = 0;
  for (const p of points) {
    cx += p.x;
    cy += p.y;
  }
  cx /= points.length;
  cy /= points.length;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (const p of points) {
    const dx = p.x - cx;
    const dy = p.y - cy;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  sxx /= points.length;
  sxy /= points.length;
  syy /= points.length;
  // Larger eigenvalue of the 2x2 covariance => major axis direction.
  const tr = sxx + syy;
  const det = sxx * syy - sxy * sxy;
  const disc = Math.sqrt(Math.max(0, (tr * tr) / 4 - det));
  const lam1 = tr / 2 + disc;
  let vx: number;
  let vy: number;
  if (Math.abs(sxy) > 1e-9) {
    vx = lam1 - syy;
    vy = sxy;
  } else if (sxx >= syy) {
    vx = 1;
    vy = 0;
  } else {
    vx = 0;
    vy = 1;
  }
  const vlen = Math.hypot(vx, vy) || 1;
  vx /= vlen;
  vy /= vlen;
  const ux = -vy;
  const uy = vx;
  let maxMajor = 0;
  let maxMinor = 0;
  for (const p of points) {
    const dx = p.x - cx;
    const dy = p.y - cy;
    const projMajor = Math.abs(dx * vx + dy * vy);
    const projMinor = Math.abs(dx * ux + dy * uy);
    if (projMajor > maxMajor) maxMajor = projMajor;
    if (projMinor > maxMinor) maxMinor = projMinor;
  }
  return {
    cx,
    cy,
    rx: Math.max(8, maxMajor),
    ry: Math.max(8, maxMinor),
    rotation: (Math.atan2(vy, vx) * 180) / Math.PI,
  };
}
