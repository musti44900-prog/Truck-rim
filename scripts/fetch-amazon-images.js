// Downloads real product images for each Amazon ASIN we ship. Each entry
// pairs an Amazon ASIN (real, verified) with the manufacturer's own CDN
// image of the exact same product (Shopify storefronts for OE Wheels and
// RockTrix, which is what these Amazon listings ship). Result lands in
// public/rims/{asin}.jpg.

const fs = require('fs');
const path = require('path');
const https = require('https');

const PRODUCTS = [
  {
    asin: 'B0CJ1YB881', // RockTrix RT112 20x9 Gunmetal - Ford F-150
    img: 'https://cdn.shopify.com/s/files/1/0264/8748/8535/files/rt112_6la1_gunmetal_001.jpg',
  },
  {
    asin: 'B0CC721NHC', // RockTrix RT113 20x9 Matte Black - Ford F-150
    img: 'https://cdn.shopify.com/s/files/1/0264/8748/8535/products/rt113_a1_6holes_black_001.jpg',
  },
  {
    asin: 'B08VPXPNDS', // OE Wheels FR76 22x9 Chrome - Ford F-150
    img: 'https://cdn.shopify.com/s/files/1/0606/6556/1148/files/FR76-22090-6135-44C-1_dce5b9d1-2640-4353-8fbc-5aed88ee2cd3.jpg',
  },
  {
    asin: 'B0BYTLR9JY', // RockTrix RT107 20x9 Gunmetal - Silverado/Sierra/Ram 1500 (19+)
    img: 'https://cdn.shopify.com/s/files/1/0264/8748/8535/products/rt107_a1gunmetal_001.jpg',
  },
  {
    asin: 'B07YM3RH1P', // OE Wheels CV32 20x9 Gloss Black - Silverado RST
    img: 'https://cdn.shopify.com/s/files/1/0606/6556/1148/files/CV32-20090-6550-28B-1_4fc31c7f-3d70-4cdc-ab97-ff22a049602f.jpg',
  },
  {
    asin: 'B08YKCW1BB', // OE Wheels CV44 20x9 Black Machined - Silverado/Yukon Denali
    img: 'https://cdn.shopify.com/s/files/1/0606/6556/1148/files/CV44-20090-6550-24MB-1_fda6bc12-9a89-40b0-8f22-c81e6444a99c.jpg',
  },
  {
    asin: 'B00I8KEMQ2', // OE Wheels CV94 20x8.5 Chrome - Silverado 1500 1999-2018
    img: 'https://cdn.shopify.com/s/files/1/0606/6556/1148/files/CV94-20085-6550-31C-1_cf0166b8-e687-4861-b5a5-617c0169c2bf.jpg',
  },
];

const OUT_DIR = path.join(__dirname, '..', 'public', 'rims');
fs.mkdirSync(OUT_DIR, { recursive: true });

function get(url, max = 5) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept': 'image/avif,image/webp,image/png,image/*;q=0.8,*/*;q=0.5',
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
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(c), headers: res.headers }));
    });
    req.on('error', reject);
    req.setTimeout(30000, () => req.destroy(new Error('timeout')));
  });
}

(async () => {
  const results = [];
  for (const { asin, img } of PRODUCTS) {
    process.stdout.write(`- ${asin} ... `);
    try {
      const res = await get(img);
      if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
      const ct = res.headers['content-type'] || '';
      if (!ct.startsWith('image/')) throw new Error(`not an image (${ct})`);
      const ext = (img.match(/\.([a-z]{3,4})(?:\?|$)/i) || [, 'jpg'])[1].toLowerCase();
      const filename = `${asin}.${ext === 'jpeg' ? 'jpg' : ext}`;
      fs.writeFileSync(path.join(OUT_DIR, filename), res.body);
      console.log(`ok (${filename}, ${(res.body.length / 1024).toFixed(0)} KB)`);
      results.push({ ok: true, asin, filename, bytes: res.body.length, src: img });
    } catch (e) {
      console.log(`FAIL: ${e.message}`);
      results.push({ ok: false, asin, error: e.message, src: img });
    }
    await new Promise(r => setTimeout(r, 300));
  }
  fs.writeFileSync(path.join(OUT_DIR, '_manifest.json'), JSON.stringify(results, null, 2));
  const ok = results.filter(r => r.ok).length;
  console.log(`\nDone: ${ok}/${results.length} images saved to public/rims/`);
})();
