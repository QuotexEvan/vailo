// Sharing an Event (slice 10).
//
//   GET /share/s/<code>
//       The link people share. A code (see share_links) stands for an Event,
//       who shared it and on which channel. Crawlers (Facebook, WhatsApp, ...)
//       read the og: tags; people are counted as a visit and sent on to the
//       app as /t/<event>?via=<code>. An Event id works too, without counting.
//   GET /share/card/<code or event>.png?size=story|og
//       The Story Card (1080x1920) or the link preview (1200x630). If the
//       sharer is going on the Event, the card says so.
//
// Env: SHARE_BASE_URL is where /s/ links are reachable from outside (the
// printed link uses it), APP_URL is the website. Local defaults only apply inside local Supabase.

import { createClient } from 'npm:@supabase/supabase-js@2.86.0';
import satori from 'npm:satori@0.63.2';
import { initWasm, Resvg } from 'npm:@resvg/resvg-wasm@2.6.2';

import { fetchCover } from './cover.ts';
import { cardElement, type CardData, type CardSize, SIZES } from './card.ts';

const PROJECT = Deno.env.get('SUPABASE_URL')!;
const local = ['localhost', '127.0.0.1', 'kong'].includes(new URL(PROJECT).hostname);
const SHARE_BASE = (Deno.env.get('SHARE_BASE_URL') || (local ? 'http://127.0.0.1:54321' : PROJECT) + '/functions/v1/share').replace(/\/$/, '');
const APP_URL = (Deno.env.get('APP_URL') || (local ? 'http://localhost:8081' : 'https://synoh.app')).replace(/\/$/, '');
const KEY = /^[a-z0-9-]{3,40}$/;
const BOTS = /bot|crawl|spider|facebookexternalhit|facebookcatalog|meta-externalagent|whatsapp|telegram|slack|discord|twitter|linkedin|preview|embed/i;

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

const here = (p: string) => new URL(p, import.meta.url);
const wasmReady = initWasm(fetch('https://unpkg.com/@resvg/resvg-wasm@2.6.2/index_bg.wasm'));
const fontsReady = Promise.all([
  Deno.readFile(here('./fonts/DelaGothicOne_400Regular.ttf')),
  Deno.readFile(here('./fonts/InstrumentSans_500Medium.ttf')),
  Deno.readFile(here('./fonts/InstrumentSans_700Bold.ttf')),
]).then(([dela, sans, sansBold]) => [
  { name: 'Dela', data: dela, weight: 400 as const, style: 'normal' as const },
  { name: 'Sans', data: sans, weight: 500 as const, style: 'normal' as const },
  { name: 'Sans', data: sansBold, weight: 700 as const, style: 'normal' as const },
]);

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const page = url.pathname.match(/\/s\/([^/]+)\/?$/);
  const card = url.pathname.match(/\/card\/([^/.]+)(?:\.png)?$/);
  try {
    if (page) return await linkPage(req, page[1]);
    if (card) return await cardImage(url, card[1]);
  } catch (e) {
    console.error(e);
    return new Response('Something went wrong', { status: 500 });
  }
  return new Response('Not found', { status: 404 });
});

type Link = { code: string | null; eventId: string; sharerId: string | null };

/** A share code, or failing that an Event id. */
async function resolve(key: string): Promise<Link | null> {
  if (!KEY.test(key)) return null;
  const { data } = await db.from('share_links').select('code, event_id, sharer_id').eq('code', key).maybeSingle();
  if (data) return { code: data.code, eventId: data.event_id, sharerId: data.sharer_id };
  return { code: null, eventId: key, sharerId: null };
}

async function linkPage(req: Request, key: string) {
  const link = await resolve(key);
  if (!link) return new Response('Not found', { status: 404 });
  const data = await load(link);
  const target = `${APP_URL}/t/${link.eventId}${link.code ? `?via=${link.code}` : ''}`;
  if (!data) return Response.redirect(`${APP_URL}/t/${link.eventId}`, 302);

  // Count people, not link-preview crawlers.
  if (link.code && !BOTS.test(req.headers.get('user-agent') ?? '')) {
    const { error } = await db.from('share_hits').insert({ kind: 'visit', code: link.code });
    if (error) console.error('visit not recorded', error.message);
  }

  const image = `${SHARE_BASE}/card/${key}.png?size=og`;
  const title = data.member ? `I'm going: ${data.title}` : `${data.title}: who's coming?`;
  const description = describe(data);
  const html = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Synoh</title>
<meta name="description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Synoh">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(`${SHARE_BASE}/s/${key}`)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(`${data.title}, ${data.when}`)}">
<meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="0; url=${esc(target)}">
<link rel="canonical" href="${esc(`${APP_URL}/t/${link.eventId}`)}">
</head><body style="font-family:system-ui,sans-serif;padding:24px">
<p><a href="${esc(target)}">Open ${esc(data.title)} on Synoh</a></p>
<script>location.replace(${JSON.stringify(target)})</script>
</body></html>`;
  return new Response(html, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
  });
}

async function cardImage(url: URL, key: string) {
  const link = await resolve(key);
  if (!link) return new Response('Not found', { status: 404 });
  const size: CardSize = url.searchParams.get('size') === 'og' ? 'og' : 'story';
  const data = await load(link);
  if (!data) return new Response('Not found', { status: 404 });

  const [fonts] = await Promise.all([fontsReady, wasmReady]);
  const { width, height } = SIZES[size];
  const svg = await satori(cardElement(data, size) as never, { width, height, fonts });
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng();
  return new Response(png, {
    headers: {
      'content-type': 'image/png',
      // Places left change, so don't keep it long.
      'cache-control': 'public, max-age=300',
      'access-control-allow-origin': '*',
      'content-disposition': `inline; filename="synoh-${link.eventId}${size === 'story' ? '-story' : ''}.png"`,
    },
  });
}

async function load(link: Link): Promise<CardData | null> {
  const id = link.eventId;
  const { data: e } = await db
    .from('events')
    .select('id, title, region, start_date, end_date, max_altitude_m, capacity, guide_slot, women_only, status, cover_url, cover_seed, host_id')
    .eq('id', id)
    .maybeSingle();
  if (!e) return null;

  const [{ data: going }, { data: assignment }] = await Promise.all([
    db.from('memberships').select('user_id').eq('event_id', id).eq('status', 'going'),
    db.from('guide_assignments').select('guide:guides(profile_id)').eq('event_id', id).maybeSingle(),
  ]);

  const goingIds = (going ?? []).map((m: { user_id: string }) => m.user_id);
  const guideProfile = (assignment?.guide as { profile_id: string | null } | null)?.profile_id ?? null;
  const hostIsGuide = !!guideProfile && guideProfile === e.host_id;
  // Group size counts the host and the guide; a host who guides counts once.
  const guidePlace = e.guide_slot === 'none' || hostIsGuide ? 0 : 1;
  const spotsLeft = e.capacity == null ? null : Math.max(0, e.capacity - goingIds.length - guidePlace);
  const started = e.start_date <= new Date().toISOString().slice(0, 10);
  const sharer = link.sharerId;

  return {
    id: e.id,
    title: e.title,
    region: e.region,
    when: compactRange(e.start_date, e.end_date),
    days: tripDays(e.start_date, e.end_date),
    altitude: e.max_altitude_m,
    womenOnly: e.women_only,
    going: goingIds.length,
    spotsLeft,
    closed: e.status !== 'open' || started,
    member: !!sharer && (goingIds.includes(sharer) || guideProfile === sharer),
    photo: await photo(e.region, e.cover_seed, e.cover_url),
    link: `${SHARE_BASE.replace(/^https?:\/\//, '')}/s/${link.code ?? e.id}`,
  };
}

function describe(d: CardData) {
  const bits = [d.when, d.days === 1 ? 'Day hike' : `${d.days} days`];
  if (d.altitude) bits.push(`up to ${d.altitude.toLocaleString('en-US')} m`);
  if (d.closed) return `${bits.join(' · ')}. This trek is no longer taking people.`;
  const places = d.spotsLeft == null ? '' : d.spotsLeft === 0 ? ' Full, waitlist open.' : ` ${d.spotsLeft} ${d.spotsLeft === 1 ? 'place' : 'places'} left.`;
  return `${bits.join(' · ')}. ${d.going} going.${places} See who's in and ask to join on Synoh.`;
}

// --- Cover photo -----------------------------------------------------------

// The files in ./photos, in the order of LIBRARY in src/components/Cover.tsx.
// (The edge runtime can't list a folder.)
const LIBRARY = ['annapurna-1', 'annapurna-2', 'annapurna-3', 'annapurna-4', 'annapurna-5', 'everest-1', 'everest-2', 'everest-3', 'everest-4', 'kathmandu-1', 'kathmandu-2', 'kathmandu-3', 'langtang-1', 'langtang-2', 'langtang-3', 'langtang-4', 'manaslu-1', 'manaslu-2', 'manaslu-3', 'manaslu-4', 'mustang-1', 'mustang-2', 'mustang-3', 'mustang-4', 'other-1', 'other-2', 'other-3'];

/** The same picture the app shows (see coverSource in src/components/Cover.tsx). */
async function photo(region: string, seed: number, url: string | null): Promise<string | null> {
  let key: string | null = null;
  if (url?.startsWith('art:')) key = url.slice(4);
  else if (url) {
    try {
      const image = await fetchCover(url, PROJECT);
      if (image) return dataUrl(image.bytes, image.type);
    } catch {
      // Invalid, oversized or unavailable covers fall back to the bundled region art.
    }
  }
  if (!key || !LIBRARY.includes(key)) {
    const set = LIBRARY.filter((k) => k.startsWith(`${region}-`));
    const pool = set.length ? set : LIBRARY;
    key = pool[Math.abs(seed) % pool.length];
  }
  return dataUrl(await Deno.readFile(here(`./photos/${key}.jpg`)), 'image/jpeg');
}

function dataUrl(bytes: Uint8Array, type: string) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${type};base64,${btoa(s)}`;
}

// --- Dates (as in src/lib/format.ts) ---------------------------------------

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (s: string) => new Date(`${s}T00:00:00Z`);
const short = (s: string) => `${MONTHS[day(s).getUTCMonth()]} ${day(s).getUTCDate()}`;

function compactRange(start: string, end: string) {
  if (start === end) return short(start);
  if (day(start).getUTCMonth() === day(end).getUTCMonth()) return `${short(start)} – ${day(end).getUTCDate()}`;
  return `${short(start)} – ${short(end)}`;
}

function tripDays(start: string, end: string) {
  return Math.round((day(end).getTime() - day(start).getTime()) / 86400000) + 1;
}

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
