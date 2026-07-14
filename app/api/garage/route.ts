import { NextRequest, NextResponse } from 'next/server';
import { del, list, put } from '@vercel/blob';
import crypto from 'crypto';

// Cross-device garage persistence. One blob per entry, keyed under a folder
// derived from the user's email so we can list a single user's entries with
// a prefix scan. Email is hashed to keep the storage paths opaque even
// though Vercel Blob URLs are technically public — guessing a hash is much
// harder than guessing an email. This is demo-grade auth (anyone who knows
// the email can call this API for it), wired this way because the user
// explicitly chose the free/simple path. Real auth (NextAuth + Google) is
// the next step.

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface GarageEntry {
  id: string;
  savedAt: number;
  ownerEmail: string;
  truck: { year: number; make: string; model: string; trim?: string };
  rim: { brand: string; name: string; imageUrl: string; amazonUrl: string };
  previewImage: string;
}

function ownerHash(email: string): string {
  return crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 32);
}

function prefixFor(email: string): string {
  return `garage/${ownerHash(email)}/`;
}

function tokenAvailable(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

export async function GET(req: NextRequest) {
  if (!tokenAvailable()) {
    return NextResponse.json({ entries: [], error: 'BLOB_NOT_CONFIGURED' }, { status: 200 });
  }
  const email = req.nextUrl.searchParams.get('email');
  if (!email) return NextResponse.json({ error: 'email required' }, { status: 400 });
  try {
    const { blobs } = await list({ prefix: prefixFor(email) });
    // Fetch each entry JSON in parallel. Vercel Blob URLs are CDN-cached so
    // this is fast even for a handful of entries.
    const entries = await Promise.all(
      blobs.map(async b => {
        const r = await fetch(b.url, { cache: 'no-store' });
        if (!r.ok) return null;
        return (await r.json()) as GarageEntry;
      })
    );
    const list_ = entries.filter((e): e is GarageEntry => e !== null);
    list_.sort((a, b) => b.savedAt - a.savedAt);
    return NextResponse.json({ entries: list_ });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'load failed' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  if (!tokenAvailable()) {
    return NextResponse.json({ error: 'BLOB_NOT_CONFIGURED' }, { status: 503 });
  }
  let body: { email?: string; entry?: Partial<GarageEntry> };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'invalid json' }, { status: 400 });
  }
  const { email, entry } = body;
  if (!email || !entry || !entry.truck || !entry.rim || !entry.previewImage) {
    return NextResponse.json({ error: 'email and complete entry required' }, { status: 400 });
  }
  const id = entry.id || `g_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const full: GarageEntry = {
    id,
    savedAt: entry.savedAt || Date.now(),
    ownerEmail: email.trim().toLowerCase(),
    truck: entry.truck as GarageEntry['truck'],
    rim: entry.rim as GarageEntry['rim'],
    previewImage: entry.previewImage,
  };
  try {
    await put(`${prefixFor(email)}${id}.json`, JSON.stringify(full), {
      access: 'public',
      addRandomSuffix: false,
      contentType: 'application/json',
    });
    return NextResponse.json({ entry: full });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'save failed' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  if (!tokenAvailable()) {
    return NextResponse.json({ error: 'BLOB_NOT_CONFIGURED' }, { status: 503 });
  }
  const email = req.nextUrl.searchParams.get('email');
  const id = req.nextUrl.searchParams.get('id');
  if (!email || !id) return NextResponse.json({ error: 'email and id required' }, { status: 400 });
  try {
    // del() takes the blob URL; we resolve it via list since we only know
    // the pathname here. Tiny scan because each user has at most a few
    // entries.
    const { blobs } = await list({ prefix: `${prefixFor(email)}${id}` });
    await Promise.all(blobs.map(b => del(b.url)));
    return NextResponse.json({ ok: true, removed: blobs.length });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'delete failed' },
      { status: 500 }
    );
  }
}
