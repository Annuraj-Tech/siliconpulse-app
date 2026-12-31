#!/usr/bin/env node
/**
 * SiliconPulse — Zero-dependency live opportunity fetcher & HTTP 200 verifier.
 * Sources (public, unauthenticated JSON/RSS):
 *   1. Devpost public hackathons JSON API (general + IoT/hardware themes)
 *   2. MLH season events page / public JSON (graceful fallback)
 *   3. IEEE Spectrum & Hackaday public RSS feeds
 *   4. Curated GitHub public internship repositories (raw JSON listings)
 *
 * Outputs: data/live-opportunities.json
 * Run:     node scripts/fetch-opportunities.js
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');

const OUT_PATH = path.join(__dirname, '..', 'data', 'live-opportunities.json');
const USER_AGENT = 'SiliconPulse-Bot/1.0 (+https://github.com/Annuraj-Tech/siliconpulse-app)';
const FETCH_TIMEOUT_MS = 12000;
const VERIFY_TIMEOUT_MS = 8000;
const VERIFY_CONCURRENCY = 8;
const MAX_INTERNSHIPS = 40;
const MAX_EVENTS = 40;

// Core hardware/ECE/VLSI keywords requested
const HW_REGEX = /\b(vlsi|rtl|verilog|systemverilog|vhdl|fpga|embedded|firmware|pcb|asic|soc|semiconductor|silicon|microcontroller|stm32|esp32|risc[- ]?v|hardware|analog|mixed[- ]?signal|chip|tapeout|eda|iot|robotics|arduino|zynq)\b/i;

// Event/workshop intent filter for editorial RSS feeds
const EVENT_INTENT_REGEX = /\b(hackathon|hack|contest|challenge|competition|workshop|webinar|summit|conference|symposium|bootcamp|fellowship|internship|intern|tapeout|shuttle|open[- ]?source|call for|register|registration|event|prize|student)\b/i;

// ---------------- Helpers ----------------

function decodeEntities(str) {
  return String(str || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeUrl(raw) {
  try {
    const u = new URL(String(raw).trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    u.hostname = u.hostname.toLowerCase();
    u.hash = '';
    for (const key of [...u.searchParams.keys()]) {
      if (key.startsWith('utm_') || key === 'ref' || key === 'source' || key === 'gh_src') {
        u.searchParams.delete(key);
      }
    }
    let out = u.toString();
    if (out.endsWith('/') && u.pathname !== '/') out = out.slice(0, -1);
    return out;
  } catch {
    return null;
  }
}

function classifyTrack(text) {
  const s = text.toLowerCase();
  if (/\b(vlsi|rtl|verilog|systemverilog|vhdl|asic|tapeout|eda|soc|risc[- ]?v|verification)\b/.test(s)) {
    return 'VLSI / RTL';
  }
  if (/\b(fpga|vivado|zynq|hls)\b/.test(s)) {
    return 'FPGA';
  }
  if (/\b(pcb|analog|mixed[- ]?signal|spice|kicad|orcad|rf|circuit)\b/.test(s)) {
    return 'Analog / PCB';
  }
  if (/\b(embedded|firmware|microcontroller|stm32|esp32|arduino|rtos|iot|robotics|mcu)\b/.test(s)) {
    return 'Embedded';
  }
  return 'VLSI / RTL';
}

function classifyEventCategory(text) {
  const s = text.toLowerCase();
  if (/\b(workshop|webinar|bootcamp|tutorial|training|seminar|course|summit|conference)\b/.test(s)) {
    return 'Workshops';
  }
  if (/\b(vlsi|rtl|verilog|asic|fpga|tapeout|eda|semiconductor|silicon|chip|risc[- ]?v)\b/.test(s)) {
    return 'VLSI';
  }
  if (/\b(embedded|firmware|iot|microcontroller|stm32|esp32|arduino|pcb|hardware|robotics)\b/.test(s)) {
    return 'Embedded';
  }
  return 'Hackathons';
}

async function fetchWithTimeout(url, options = {}, timeoutMs = FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        'Accept': options.accept || 'application/json, text/xml, application/rss+xml, text/html;q=0.8, */*;q=0.5',
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

function parseRssItems(xml) {
  const items = [];
  const itemMatches = xml.match(/<(item|entry)\b[\s\S]*?<\/\1>/gi) || [];
  for (const block of itemMatches) {
    const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const linkHrefMatch = block.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
    const linkTagMatch = block.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
    const descMatch = block.match(/<(description|summary|content)[^>]*>([\s\S]*?)<\/\1>/i);
    const dateMatch = block.match(/<(pubDate|published|updated)[^>]*>([\s\S]*?)<\/\1>/i);

    const title = decodeEntities(titleMatch ? titleMatch[1] : '');
    const link = decodeEntities(linkHrefMatch ? linkHrefMatch[1] : (linkTagMatch ? linkTagMatch[1] : ''));
    const desc = decodeEntities(descMatch ? descMatch[2] : '').slice(0, 200);
    const pubRaw = decodeEntities(dateMatch ? dateMatch[2] : '');
    const parsedDate = pubRaw ? new Date(pubRaw) : null;
    const dateIso = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate.toISOString().slice(0, 10) : '';

    if (title && link) {
      items.push({ title, url: link, description: desc, date: dateIso });
    }
  }
  return items;
}

// ---------------- Source Fetchers ----------------

async function fetchDevpost() {
  const urls = [
    'https://devpost.com/api/hackathons?status[]=open&status[]=upcoming&per_page=40&order_by=recently-added',
    'https://devpost.com/api/hackathons?themes[]=IoT&status[]=open&status[]=upcoming&per_page=30',
  ];
  const collected = [];
  let ok = false;

  for (const endpoint of urls) {
    try {
      const res = await fetchWithTimeout(endpoint, { accept: 'application/json' });
      if (!res.ok) continue;
      const data = await res.json();
      ok = true;
      for (const h of data.hackathons || []) {
        const themes = (h.themes || []).map((t) => t.name).join(' ');
        const haystack = `${h.title || ''} ${h.organization_name || ''} ${themes}`;
        if (!HW_REGEX.test(haystack)) continue;
        collected.push({
          title: decodeEntities(h.title),
          org: decodeEntities(h.organization_name || 'Devpost'),
          platform: 'Devpost',
          kind: 'event',
          category: classifyEventCategory(haystack),
          track: classifyTrack(haystack),
          location: h.displayed_location?.location || 'Online',
          date: h.submission_period_dates || '',
          deadline: h.time_left_to_submission || '',
          url: h.url,
          summary: themes ? `Themes: ${themes}` : 'Open / upcoming hardware hackathon on Devpost.',
        });
      }
    } catch (err) {
      console.warn(`[devpost] warning: ${err.message}`);
    }
  }
  return { name: 'Devpost Public API', ok, items: collected };
}

async function fetchMLH() {
  const collected = [];
  let ok = false;
  const endpoints = [
    'https://mlh.io/seasons/2027/events',
    'https://mlh.io/events',
  ];

  for (const endpoint of endpoints) {
    try {
      const res = await fetchWithTimeout(endpoint, { accept: 'text/html, application/json' });
      if (!res.ok) continue;
      const body = await res.text();
      ok = true;

      // Extract structured event cards from MLH HTML safely
      const cards = body.match(/<div[^>]*class="[^"]*event[^"]*"[\s\S]*?<\/div>\s*<\/div>/gi) || [];
      for (const card of cards) {
        const linkM = card.match(/href="(https:\/\/[^"]+)"/i);
        const nameM = card.match(/<h3[^>]*class="[^"]*event-name[^"]*"[^>]*>([\s\S]*?)<\/h3>/i);
        const dateM = card.match(/<p[^>]*class="[^"]*event-date[^"]*"[^>]*>([\s\S]*?)<\/p>/i);
        const locM = card.match(/<div[^>]*class="[^"]*event-location[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
        if (!linkM || !nameM) continue;
        const title = decodeEntities(nameM[1]);
        const haystack = `${title} hackathon`;
        if (!HW_REGEX.test(haystack)) continue;
        collected.push({
          title,
          org: 'MLH',
          platform: 'MLH',
          kind: 'event',
          category: 'Hackathons',
          track: classifyTrack(haystack),
          location: decodeEntities(locM ? locM[1] : 'Global'),
          date: decodeEntities(dateM ? dateM[1] : ''),
          deadline: '',
          url: linkM[1],
          summary: 'Official Major League Hacking season event.',
        });
      }
      if (collected.length > 0) break;
    } catch (err) {
      console.warn(`[mlh] warning: ${err.message}`);
    }
  }
  return { name: 'MLH Events', ok, items: collected };
}

async function fetchRssFeeds() {
  const feeds = [
    { name: 'IEEE Spectrum', platform: 'IEEE', url: 'https://spectrum.ieee.org/feeds/feed.rss' },
    { name: 'Hackaday', platform: 'Hackaday', url: 'https://hackaday.com/blog/feed/' },
    { name: 'Tiny Tapeout', platform: 'Tiny Tapeout', url: 'https://tinytapeout.com/feed.xml' },
  ];
  const collected = [];
  let okCount = 0;

  for (const feed of feeds) {
    try {
      const res = await fetchWithTimeout(feed.url, { accept: 'application/rss+xml, application/xml, text/xml' });
      if (!res.ok) continue;
      const xml = await res.text();
      okCount++;
      const parsed = parseRssItems(xml);
      for (const item of parsed) {
        const haystack = `${item.title} ${item.description}`;
        if (!HW_REGEX.test(haystack) || !EVENT_INTENT_REGEX.test(haystack)) continue;
        collected.push({
          title: item.title,
          org: feed.name,
          platform: feed.platform,
          kind: /\bintern(ship)?\b/i.test(haystack) ? 'internship' : 'event',
          category: classifyEventCategory(haystack),
          track: classifyTrack(haystack),
          location: 'Online / Check link',
          date: item.date,
          deadline: '',
          url: item.url,
          summary: item.description || `${feed.name} announcement.`,
        });
      }
    } catch (err) {
      console.warn(`[rss:${feed.name}] warning: ${err.message}`);
    }
  }
  return { name: 'IEEE / Hackaday / Tiny Tapeout RSS', ok: okCount > 0, items: collected };
}

async function fetchGitHubInternships() {
  const repos = [
    {
      name: 'SimplifyJobs Summer 2027',
      url: 'https://raw.githubusercontent.com/SimplifyJobs/Summer2027-Internships/dev/.github/scripts/listings.json',
    },
    {
      name: 'SimplifyJobs Summer 2026',
      url: 'https://raw.githubusercontent.com/SimplifyJobs/Summer2026-Internships/dev/.github/scripts/listings.json',
    },
    {
      name: 'vanshb03 Summer 2026',
      url: 'https://raw.githubusercontent.com/vanshb03/Summer2026-Internship/dev/.github/scripts/listings.json',
    },
    {
      name: 'SimplifyJobs New Grad',
      url: 'https://raw.githubusercontent.com/SimplifyJobs/New-Grad-Positions/dev/.github/scripts/listings.json',
    },
  ];
  const collected = [];
  let okCount = 0;

  for (const src of repos) {
    try {
      const res = await fetchWithTimeout(src.url, { accept: 'application/json' });
      if (!res.ok) continue;
      const listings = await res.json();
      if (!Array.isArray(listings)) continue;
      okCount++;

      // Prefer active hardware/ECE internships sorted newest first
      const matches = [];
      for (const item of listings) {
        if (item.active === false) continue;
        if (item.is_visible === false) continue;
        const category = String(item.category || '');
        const title = String(item.title || '');
        const company = String(item.company_name || '');
        const haystack = `${title} ${company} ${category}`;
        const isHwCategory = /hardware|embedded|semiconductor|silicon|asic|fpga|vlsi|electrical/i.test(category);
        if (!isHwCategory && !HW_REGEX.test(haystack)) continue;
        if (!item.url) continue;

        const locs = Array.isArray(item.locations) ? item.locations.slice(0, 3).join(', ') : '';
        const ts = typeof item.date_posted === 'number'
          ? new Date(item.date_posted * 1000).toISOString().slice(0, 10)
          : String(item.date_posted || '').slice(0, 10);

        matches.push({
          title: decodeEntities(title),
          org: decodeEntities(company || 'Company'),
          platform: 'GitHub Repo',
          kind: 'internship',
          category: 'Internships',
          track: classifyTrack(haystack),
          location: locs || 'Check posting',
          date: ts,
          deadline: '',
          url: item.url,
          summary: `${src.name}${category ? ` · ${category}` : ''}`,
        });
      }

      matches.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      // Take top 30 per repo before link verification so runtime stays fast
      collected.push(...matches.slice(0, 30));
    } catch (err) {
      console.warn(`[github-internships:${src.name}] warning: ${err.message}`);
    }
  }
  return { name: 'Curated GitHub Internship Repos', ok: okCount > 0, items: collected };
}

// ---------------- HTTP 200 Link Verification ----------------

async function verifyHttp200(url) {
  try {
    const headRes = await fetchWithTimeout(
      url,
      { method: 'HEAD', accept: 'text/html,application/xhtml+xml,*/*;q=0.8' },
      VERIFY_TIMEOUT_MS
    );
    if (headRes.status === 200) return true;
    // Some servers disallow HEAD (405) or return 403/400 on HEAD only -> fallback to lightweight GET
    if (headRes.status === 405 || headRes.status === 403 || headRes.status === 400 || headRes.status === 501) {
      const getRes = await fetchWithTimeout(
        url,
        { method: 'GET', accept: 'text/html,application/xhtml+xml,*/*;q=0.8', headers: { Range: 'bytes=0-1024' } },
        VERIFY_TIMEOUT_MS
      );
      if (getRes.body && typeof getRes.body.cancel === 'function') {
        getRes.body.cancel().catch(() => {});
      }
      return getRes.status === 200;
    }
    return false;
  } catch {
    return false;
  }
}

async function filterVerified(items) {
  const verified = [];
  let idx = 0;

  async function worker() {
    while (idx < items.length) {
      const current = items[idx++];
      const ok = await verifyHttp200(current.url);
      if (ok) {
        verified.push({ ...current, httpStatus: 200, verified: true });
      }
    }
  }

  const workers = Array.from({ length: Math.min(VERIFY_CONCURRENCY, items.length) }, worker);
  await Promise.all(workers);
  return verified;
}

// ---------------- Main ----------------

async function main() {
  console.log('[SiliconPulse] Starting live opportunity fetch...');

  const results = await Promise.all([
    fetchDevpost(),
    fetchMLH(),
    fetchRssFeeds(),
    fetchGitHubInternships(),
  ]);

  const sourcesMeta = {};
  const rawItems = [];
  for (const r of results) {
    sourcesMeta[r.name] = { ok: r.ok, matched: r.items.length };
    rawItems.push(...r.items);
    console.log(`  - ${r.name}: ok=${r.ok}, matched=${r.items.length}`);
  }

  // Deduplicate by normalized URL
  const seen = new Set();
  const deduped = [];
  for (const item of rawItems) {
    const norm = normalizeUrl(item.url);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    deduped.push({ ...item, url: norm });
  }
  console.log(`[SiliconPulse] Deduplicated candidates: ${deduped.length}`);

  // Verify HTTP 200 on every candidate
  const verified = await filterVerified(deduped);
  console.log(`[SiliconPulse] Verified HTTP 200 items: ${verified.length}`);

  // Split & sort newest first
  const internships = verified
    .filter((x) => x.kind === 'internship')
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    .slice(0, MAX_INTERNSHIPS);

  const events = verified
    .filter((x) => x.kind === 'event')
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    .slice(0, MAX_EVENTS);

  // Guard: do not clobber existing verified data if all sources failed transiently
  if (verified.length === 0 && fs.existsSync(OUT_PATH)) {
    try {
      const existing = JSON.parse(fs.readFileSync(OUT_PATH, 'utf8'));
      const hadExisting = (existing.internships?.length || 0) + (existing.events?.length || 0) > 0;
      if (hadExisting) {
        console.log('[SiliconPulse] 0 new verified items — keeping previous verified file intact.');
        return;
      }
    } catch {
      // Proceed to write fresh JSON
    }
  }

  const output = {
    updatedAt: new Date().toISOString(),
    stats: {
      fetchedSources: results.filter((r) => r.ok).length,
      totalSources: results.length,
      matched: deduped.length,
      verified: verified.length,
      internships: internships.length,
      events: events.length,
    },
    sources: sourcesMeta,
    internships,
    events,
  };

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(output, null, 2) + '\n', 'utf8');
  console.log(`[SiliconPulse] Wrote ${OUT_PATH} (${internships.length} internships, ${events.length} events).`);
}

main().catch((err) => {
  console.error('[SiliconPulse] Fatal error:', err);
  process.exit(1);
});
