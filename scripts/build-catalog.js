/* eslint-disable */
// Reads INDEX.csv (provided by the client) plus a hard-coded price map taken
// from the client's spec tables, and writes lib/data.ts. Run with:
//   node scripts/build-catalog.js
//
// The CSV is the source of truth for rim id, name, size, finish, bolt
// pattern, fitment, and image files. Prices live in this script because the
// client gave them per-truck table (and we can't infer them from the CSV).

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const CSV_PATH = path.join(ROOT, 'INDEX.csv');
const OUT_PATH = path.join(ROOT, 'lib', 'data.ts');

// Trucks: nine fitments the client explicitly listed. Bolt patterns come from
// their spec sheet; year ranges are "from year X onwards" as labeled.
const TRUCKS = [
  { id: 'ram-1500',   make: 'RAM',        model: '1500', year: 2019, trim: '2019+', boltPattern: '6x139.7', wheelSize: '17-22"' },
  { id: 'ram-2500',   make: 'RAM',        model: '2500', year: 2012, trim: '2012+', boltPattern: '8x165.1', wheelSize: '17-22"' },
  { id: 'ram-3500',   make: 'RAM',        model: '3500', year: 2012, trim: '2012+', boltPattern: '8x165.1', wheelSize: '17-22"' },
  { id: 'ford-f150',  make: 'Ford',       model: 'F-150', year: 2015, trim: '2015+', boltPattern: '6x135',   wheelSize: '17-22"' },
  { id: 'ford-f250',  make: 'Ford',       model: 'F-250', year: 1999, trim: '1999+', boltPattern: '8x170',   wheelSize: '17-22"' },
  { id: 'ford-f350',  make: 'Ford',       model: 'F-350', year: 1999, trim: '1999+', boltPattern: '8x170',   wheelSize: '17-22"' },
  { id: 'chevy-1500', make: 'Chevrolet',  model: 'Silverado 1500', year: 2019, trim: '2019+', boltPattern: '6x139.7', wheelSize: '17-22"' },
  { id: 'chevy-2500', make: 'Chevrolet',  model: 'Silverado 2500', year: 2011, trim: '2011+', boltPattern: '8x180',   wheelSize: '17-22"' },
  { id: 'chevy-3500', make: 'Chevrolet',  model: 'Silverado 3500', year: 2011, trim: '2011+', boltPattern: '8x180',   wheelSize: '17-22"' },
];

// Map CSV's free-form "fits_trucks" tokens to our truck IDs.
const FIT_MAP = {
  'Ram 1500': 'ram-1500',
  'Ram 2500': 'ram-2500',
  'Ram 3500': 'ram-3500',
  'Ford F-150': 'ford-f150',
  'Ford F-250': 'ford-f250',
  'Ford F-350': 'ford-f350',
  'Silverado 1500': 'chevy-1500',
  'Silverado 2500': 'chevy-2500',
  'Silverado 3500': 'chevy-3500',
};

// Prices taken verbatim from the client's per-truck tables.
const PRICES = {
  fuel_d560_vapor_17x10: '$293', fuel_d560_vapor_17x9_6x135: '$231',
  fuel_d560_vapor_8x165: '$460', fuel_d560_vapor_8x180: '$460',
  fuel_d679_rebel_17x9: '$299', fuel_d679_rebel_20x9_6x135: '$399',
  fuel_d679_rebel_22x10_6x135: '$403', fuel_d679_rebel_8x170: '$360',
  fuel_d679_rebel_8x180: '$424',
  fuel_rebel_18x9: '$319', fuel_rebel_20x9: '$399',
  fuel_d610_maverick_6lug: '$446', fuel_d610_maverick_8x180: '$525',
  fuel_d700_18x9: '$370',
  fuel_d625_hostage_18x9: '$370', fuel_d625_hostage_8x165: '$460', fuel_d625_hostage_8x170: '$460',
  fuel_assault_18x9: '$368', fuel_assault_20x9: '$425',
  fuel_contra_18x9: '$395',
  method_317_20x9: '$390',
  fuel_d674_17x9: '$284',
  fuel_d579_vector_8x165: '$460', fuel_d579_vector_8x170: '$460',
  fuel_d581_triton_8x165: '$525',
  fuel_d747_lockdown_8x165: '$427',
  fuel_d546_assault_8x165: '$525', fuel_d546_assault_8x180: '$525',
  fuel_rebel_d675_8x165: '$424',
  moto_metal_mo970_8x165: '$333',
  fuel_d675_8x165: '$424', fuel_d675_blitz_8x170: '$424', fuel_d675_blitz_8x180: '$424',
  fuel_d694_covert_8x165: '$485',
  fuel_d531_hostage_20x10: '$460',
  fuel_d569_vapor_ddt_8x170: '$526',
  fuel_d538_maverick_20x9: '$425', fuel_d538_maverick_8x170: '$525',
  fuel_vapor_bd_20x10: '$391',
  fuel_d596_sledge_8x170: '$460',
  fuel_d864_hurricane_8x170: '$460',
  fuel_d517_krank_8x170: '$525',
  fuel_d803_flame_8x170: '$525',
  fuel_d824_traction_8x180: '$460',
  fuel_d726_militia_8x180: '$411',
  fuel_fc857_rincon_8x180: '$451',
  fuel_fc854_flux_8x180: '$424',
  fuel_d673_blitz_8x180: '$489',
};

function parseCsv(text) {
  const lines = text.split(/\r?\n/).filter(l => l.trim());
  const header = lines.shift().split(',');
  return lines.map(line => {
    const cells = line.split(',');
    const row = {};
    header.forEach((h, i) => { row[h.trim()] = (cells[i] || '').trim(); });
    return row;
  });
}

function rimFromRow(row) {
  const key = row.model_key;
  const files = row.image_files.split(';').map(s => s.trim()).filter(Boolean);
  const fits = row.fits_trucks.split(';').map(s => s.trim()).filter(Boolean);
  const truckIds = fits.map(f => FIT_MAP[f]).filter(Boolean);
  const asinMatch = row.amazon_url.match(/\/dp\/([A-Z0-9]+)/);
  const asin = asinMatch ? asinMatch[1] : '';
  return {
    id: key,
    name: row.wheel,
    brand: row.wheel.split(' ')[0],
    imageUrl: `/rims/${files[0]}`,
    alternateImages: files.slice(1).map(f => `/rims/${f}`),
    compatibleTruckIds: truckIds,
    asin,
    size: row.size,
    specs: `${row.finish}, ${row.bolt_pattern}`,
    price: PRICES[key] || '',
  };
}

function ts(strLit) { return JSON.stringify(strLit); }

function emit() {
  const csv = fs.readFileSync(CSV_PATH, 'utf8');
  const rows = parseCsv(csv);
  const rims = rows.map(rimFromRow);

  let out = '';
  out += "import { Truck, Rim } from './types';\n\n";
  out += "// AUTO-GENERATED by scripts/build-catalog.js from INDEX.csv.\n";
  out += "// Edit the CSV (or the script's PRICES/TRUCKS tables) and re-run, do not edit by hand.\n\n";
  out += "const AFFILIATE_TAG = process.env.NEXT_PUBLIC_AMAZON_AFFILIATE_TAG || '';\n";
  out += "function amazon(asin: string): string {\n";
  out += "  const base = `https://www.amazon.com/dp/${asin}`;\n";
  out += "  return AFFILIATE_TAG ? `${base}?tag=${AFFILIATE_TAG}` : base;\n";
  out += "}\n\n";
  out += `export const trucks: Truck[] = ${JSON.stringify(TRUCKS, null, 2)};\n\n`;

  out += "export const rims: Rim[] = [\n";
  for (const r of rims) {
    out += "  {\n";
    out += `    id: ${ts(r.id)},\n`;
    out += `    name: ${ts(r.name)},\n`;
    out += `    brand: ${ts(r.brand)},\n`;
    out += `    imageUrl: ${ts(r.imageUrl)},\n`;
    out += `    alternateImages: ${JSON.stringify(r.alternateImages)},\n`;
    out += `    compatibleTruckIds: ${JSON.stringify(r.compatibleTruckIds)},\n`;
    out += `    amazonUrl: amazon(${ts(r.asin)}),\n`;
    out += `    size: ${ts(r.size)},\n`;
    out += `    specs: ${ts(r.specs)},\n`;
    if (r.price) out += `    price: ${ts(r.price)},\n`;
    out += "  },\n";
  }
  out += "];\n\n";
  out += "export function getRimsForTruck(truckId: string): Rim[] {\n";
  out += "  return rims.filter(rim => rim.compatibleTruckIds.includes(truckId));\n}\n\n";
  out += "export function getTruckById(id: string): Truck | undefined {\n";
  out += "  return trucks.find(t => t.id === id);\n}\n\n";
  out += "export function getRimById(id: string): Rim | undefined {\n";
  out += "  return rims.find(r => r.id === id);\n}\n";

  fs.writeFileSync(OUT_PATH, out, 'utf8');
  console.log(`wrote ${rims.length} rims and ${TRUCKS.length} trucks to ${OUT_PATH}`);
}

emit();
