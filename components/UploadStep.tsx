'use client';

import { useRef, useState } from 'react';
import { useStore } from '@/lib/store';
import { resizeImage } from '@/lib/imageResize';

interface Props {
  onNext: () => void;
}

export default function UploadStep({ onNext }: Props) {
  const { uploadedImage, setUploadedImage } = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string>();
  const [processing, setProcessing] = useState(false);

  const handleFile = async (file: File) => {
    setError(undefined);
    if (!file.type.startsWith('image/')) {
      setError('Please upload an image file (JPG, PNG).');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError('Image too large. Please keep it under 15MB.');
      return;
    }
    // Downscale before storing so every downstream consumer (preview, API
    // upload, fal storage) sees a ~1536 px JPEG instead of a 4-8 MP phone
    // capture. Cuts the API request body by ~10x on typical inputs and
    // removes the fal storage re-upload hop entirely.
    setProcessing(true);
    try {
      const resized = await resizeImage(file);
      setUploadedImage(resized);
    } catch {
      // Fallback to raw upload if resize fails — never block the flow.
      const reader = new FileReader();
      reader.onload = e => setUploadedImage(e.target?.result as string);
      reader.readAsDataURL(file);
    } finally {
      setProcessing(false);
    }
  };

  const handleContinue = () => {
    if (!uploadedImage) {
      setError('Please upload a truck photo first.');
      return;
    }
    onNext();
  };

  return (
    <div className="max-w-3xl mx-auto">
      <p className="eyebrow mb-2">Step 1 of 4</p>
      <h1 className="text-4xl sm:text-5xl font-black tracking-tight leading-[1.05] mb-3">
        Upload Your Truck
      </h1>
      <p className="text-[color:var(--muted)] text-base mb-8 max-w-xl">
        Upload a clear photo of your truck from the side. Our AI handles the rest —
        detection, masking, and compositing the selected rim into place.
      </p>

      <div
        onClick={() => fileRef.current?.click()}
        onDragOver={e => e.preventDefault()}
        onDrop={e => {
          e.preventDefault();
          const f = e.dataTransfer.files?.[0];
          if (f) handleFile(f);
        }}
        className="relative cursor-pointer rounded-2xl border-2 border-dashed transition-colors overflow-hidden"
        style={{ borderColor: '#333', background: '#161616' }}
      >
        {processing ? (
          <div className="py-20 px-6 text-center">
            <p className="text-sm font-semibold uppercase tracking-[0.18em]" style={{ color: 'var(--accent)' }}>
              Optimizing photo…
            </p>
          </div>
        ) : uploadedImage ? (
          <div className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={uploadedImage}
              alt="Truck preview"
              className="w-full max-h-[460px] object-contain bg-black"
            />
            <div className="absolute bottom-3 right-3 rounded-full bg-black/70 backdrop-blur px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider">
              Click to replace
            </div>
          </div>
        ) : (
          <div className="py-20 px-6 text-center">
            <div
              className="mx-auto w-14 h-14 rounded-full flex items-center justify-center mb-5"
              style={{ background: '#222' }}
            >
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="var(--accent)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 19V5" />
                <path d="m5 12 7-7 7 7" />
              </svg>
            </div>
            <p className="text-sm font-semibold uppercase tracking-[0.18em]">Upload Photo</p>
            <p className="text-xs text-[color:var(--muted-2)] mt-2 uppercase tracking-wider">
              Tips for best results
            </p>
          </div>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={e => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
          }}
        />
      </div>

      <details className="mt-5 group rounded-xl bg-surface border border-line">
        <summary className="list-none cursor-pointer flex items-center justify-between px-4 py-3.5">
          <span className="eyebrow">Tips for best results</span>
          <span className="text-[color:var(--muted-2)] group-open:rotate-180 transition-transform">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </span>
        </summary>
        <ul className="text-sm text-[color:var(--muted)] space-y-1.5 px-4 pb-4 list-disc list-inside">
          <li>Side view or 3/4 angle of your truck</li>
          <li>Both front and rear wheels visible</li>
          <li>Decent lighting, not too blurry</li>
          <li>Truck fully in frame</li>
        </ul>
      </details>

      {error && <p className="mt-4 text-[color:var(--danger)] text-sm">{error}</p>}

      <div className="flex justify-end mt-8">
        <button onClick={handleContinue} className="btn-primary" disabled={!uploadedImage}>
          Next
        </button>
      </div>
    </div>
  );
}
