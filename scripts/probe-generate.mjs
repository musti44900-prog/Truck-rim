// One-shot probe for /api/generate-preview. Sends a minimal valid payload
// to production and prints whatever the server returns. Used to flush out
// 502 error bodies that vercel logs hides.

import { readFileSync } from 'node:fs';

const endpoint = process.argv[2] || 'https://truck-rim-preview.vercel.app/api/generate-preview';

// Tiny 4x3 red JPEG so the body has a valid data URL the server can decode.
// 4x3 keeps our aspectRatioFromImage helper happy (snaps to 4:3).
const tinyJpegB64 =
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/2wBDAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAARCAADAAQDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAr/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AL+AB//Z';
const truckImage = `data:image/jpeg;base64,${tinyJpegB64}`;

const payload = {
  truckImage,
  rimImage: 'https://m.media-amazon.com/images/I/71c8t9aBP0L._AC_SX679_.jpg',
  rimName: 'Probe',
  rimBrand: 'Probe',
  truckLabel: '2023 Ford F-150',
  detection: {
    front: { cx: 100, cy: 100, rx: 40, ry: 40, rotation: 0 },
    rear:  { cx: 200, cy: 100, rx: 40, ry: 40, rotation: 0 },
    maskDataUrl: truckImage,
  },
};

const started = Date.now();
const res = await fetch(endpoint, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(payload),
});
const elapsedMs = Date.now() - started;
const text = await res.text();
console.log(`HTTP ${res.status} (${elapsedMs}ms)`);
console.log(text.slice(0, 4000));
