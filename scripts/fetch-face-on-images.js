// For each Amazon ASIN, download every known manufacturer-CDN variant and pick
// the one whose rim bbox is closest to square (1:1) - that is the face-on shot.
// The winner is saved as public/rims/{ASIN}.jpg (replacing any older 3/4-angle
// shot). Losers are saved as {ASIN}-altN.jpg so the UI can offer alternates.
const fs = require('fs');
const path = require('path');
const https = require('https');
const jpeg = require('jpeg-js');

const PRODUCTS = [
  {
    asin: 'B0CJ1YB881', // RockTrix RT112 Gunmetal 6lug
    candidates: [
      'https://cdn.shopify.com/s/files/1/0264/8748/8535/files/rt112_6la1_gunmetal_001.jpg',
      'https://cdn.shopify.com/s/files/1/0264/8748/8535/files/rt112_6la2_gunmetal_001.jpg',
      'https://cdn.shopify.com/s/files/1/0264/8748/8535/files/rt112_6la3_gunmetal_001.jpg',
      'https://cdn.shopify.com/s/files/1/0264/8748/8535/files/rt112_6la4_gunmetal_001.jpg',
    ],
  },
  {
    asin: 'B0CC721NHC', // RockTrix RT113 Matte Black 6lug
    candidates: [
      'https://cdn.shopify.com/s/files/1/0264/8748/8535/products/rt113_a1_6holes_black_001.jpg',
      'https://cdn.shopify.com/s/files/1/0264/8748/8535/products/rt113_a2_6holes_black_001.jpg',
      'https://cdn.shopify.com/s/files/1/0264/8748/8535/products/rt113_a3_6holes_black_001.jpg',
      'https://cdn.shopify.com/s/files/1/0264/8748/8535/products/rt113_a4_6holes_black_001.jpg',
    ],
  },
  {
    asin: 'B0BYTLR9JY', // RockTrix RT107 Gunmetal
    candidates: [
      'https://cdn.shopify.com/s/files/1/0264/8748/8535/products/rt107_a1gunmetal_001.jpg',
      'https://cdn.shopify.com/s/files/1/0264/8748/8535/products/rt107_a2gunmetal_001.jpg',
      'https://cdn.shopify.com/s/files/1/0264/8748/8535/products/rt107_a3gunmetal_001.jpg',
      'https://cdn.shopify.com/s/files/1/0264/8748/8535/products/rt107_a4gunmetal_001.jpg',
    ],
  },
  {
    asin: 'B08VPXPNDS', // OE Wheels FR76 Chrome
    candidates: [
      'https://cdn.shopify.com/s/files/1/0606/6556/1148/files/FR76-22090-6135-44C-1_dce5b9d1-2640-4353-8fbc-5aed88ee2cd3.jpg',
      'https://cdn.shopify.com/s/files/1/0606/6556/1148/files/FR76-22090-6135-44C-2.jpg',
      'https://cdn.shopify.com/s/files/1/0606/6556/1148/files/FR76-22090-6135-44C-3.jpg',
    ],
  },
  {
    asin: 'B07YM3RH1P', // OE Wheels CV32 Gloss Black
    candidates: [
      'https://cdn.shopify.com/s/files/1/0606/6556/1148/files/CV32-20090-6550-28B-1_4fc31c7f-3d70-4cdc-ab97-ff22a049602f.jpg',
      'https://cdn.shopify.com/s/files/1/0606/6556/1148/files/CV32-20090-6550-28B-2.jpg',
      'https://cdn.shopify.com/s/files/1/0606/6556/1148/files/CV32-20090-6550-28B-3.jpg',
    ],
  },
  {
    asin: 'B08YKCW1BB', // OE Wheels CV44 Black Machined
    candidates: [
      'https://cdn.shopify.com/s/files/1/0606/6556/1148/files/CV44-20090-6550-24MB-1_fda6bc12-9a89-40b0-8f22-c81e6444a99c.jpg',
      'https://cdn.shopify.com/s/files/1/0606/6556/1148/files/CV44-20090-6550-24MB-2.jpg',
      'https://cdn.shopify.com/s/files/1/0606/6556/1148/files/CV44-20090-6550-24MB-3.jpg',
    ],
  },
  {
    asin: 'B00I8KEMQ2', // OE Wheels CV94 Chrome
    candidates: [
      'https://cdn.shopify.com/s/files/1/0606/6556/1148/files/CV94-20085-6550-31C-1_cf0166b8-e687-4861-b5a5-617c0169c2bf.jpg',
      'https://cdn.shopify.com/s/files/1/0606/6556/1148/files/CV94-20085-6550-31C-2.jpg',
      'https://cdn.shopify.com/s/files/1/0606/6556/1148/files/CV94-20085-6550-31C-3.jpg',
    ],
  },
];

const OUT_DIR = path.join(__dirname, '..', 'public', 'rims');
fs.mkdirSync(OUT_DIR, { recursive: true });

function get(url, max = 5) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0',
        'Accept': 'image/*,*/*;q=0.5',
        'Accept-Encoding': 'identity',
      },
    }, res => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && max > 0) {
        res.resume();
        resolve(get(new URL(res.headers.location, url).toString(), max - 1));
        return;
      }
      const c = [];
      res.on('data', d => c.push(d));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(c) }));
    });
    req.on('error', reject);
    req.setTimeout(30000, () => req.destroy(new Error('timeout')));
  });
}

// Score an image by how square its non-white bbox is (1.0 = face-on, >1 = tilt).
function scoreFaceOn(buffer) {
  const img = jpeg.decode(buffer, { useTArray: true, maxMemoryUsageInMB: 256 });
  const { width: w, height: h, data } = img;
  let minX = w, minY = h, maxX = -1, maxY = -1;
  const step = Math.max(1, Math.floor(Math.min(w, h) / 400));
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const i = (y * w + x) * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (Math.min(r, g, b) < 215) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return { aspect: Infinity, area: 0 };
  const bw = maxX - minX, bh = maxY - minY;
  return { aspect: Math.max(bw, bh) / Math.max(1, Math.min(bw, bh)), area: bw * bh, w: bw, h: bh };
}

(async () => {
  const manifest = [];
  for (const { asin, candidates } of PRODUCTS) {
    console.log(`\n=== ${asin} (${candidates.length} candidates) ===`);
    const scored = [];
    for (const url of candidates) {
      try {
        const res = await get(url);
        if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
        const s = scoreFaceOn(res.body);
        scored.push({ url, body: res.body, ...s });
        console.log(`  aspect=${s.aspect.toFixed(3)} bbox=${s.w}x${s.h} ${url.split('/').pop()}`);
      } catch (e) {
        console.log(`  FAIL ${url.split('/').pop()}: ${e.message}`);
      }
      await new Promise(r => setTimeout(r, 200));
    }
    if (!scored.length) {
      manifest.push({ asin, error: 'no candidates fetched' });
      continue;
    }
    scored.sort((a, b) => a.aspect - b.aspect);
    const winner = scored[0];
    fs.writeFileSync(path.join(OUT_DIR, `${asin}.jpg`), winner.body);
    console.log(`  -> WINNER aspect=${winner.aspect.toFixed(3)} (${winner.url.split('/').pop()})`);
    scored.slice(1).forEach((s, i) => {
      fs.writeFileSync(path.join(OUT_DIR, `${asin}-alt${i + 1}.jpg`), s.body);
    });
    manifest.push({
      asin,
      winner: { url: winner.url, aspect: winner.aspect },
      alts: scored.slice(1).map(s => ({ url: s.url, aspect: s.aspect })),
    });
  }
  fs.writeFileSync(path.join(OUT_DIR, '_face-on-manifest.json'), JSON.stringify(manifest, null, 2));
  console.log('\nDone.');
})();
