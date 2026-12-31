#!/usr/bin/env node
/**
 * SiliconPulse — Zero-dependency live opportunity fetcher, relevance scorer & HTTP 200 verifier.
 *
 * Public, unauthenticated sources:
 *   1. Devpost public hackathons JSON API (general + IoT/hardware themes)
 *   2. Unstop public search API (VLSI / Embedded internships, hackathons & workshops)
 *   3. Devfolio public hackathons API
 *   4. MLH season events
 *   5. FOSSi Foundation, RISC-V, Tiny Tapeout, ChipIN / C2S, IEEE Spectrum & Hackaday feeds
 *   6. Curated global & India/hardware GitHub internship repos (JSON + Markdown tables)
 *
 * Output: data/live-opportunities.json (sorted by relevance score DESC, then date DESC)
 * Run:    node scripts/fetch-opportunities.js
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');

const OUT_PATH = path.join(__dirname, '..', 'data', 'live-opportunities.json');
const USER_AGENT = 'SiliconPulse-Bot/1.1 (+https://github.com/Annuraj-Tech/siliconpulse-app)';
const FETCH_TIMEOUT_MS = 12000;
const VERIFY_TIMEOUT_MS = 8000;
const VERIFY_CONCURRENCY = 8;
const MAX_INTERNSHIPS = 45;
const MAX_EVENTS = 45;

// Core hardware / ECE / VLSI keywords
const CORE_ECE_REGEX = /\b(vlsi|rtl|verilog|systemverilog|vhdl|fpga|embedded|firmware|pcb|asic|soc|semiconductor|silicon|microcontroller|stm32|esp32|risc[- ]?v|analog|mixed[- ]?signal|chip|tapeout|eda|physical design|dft|sta|vivado|zynq)\b/i;
const HW_REGEX = /\b(vlsi|rtl|verilog|systemverilog|vhdl|fpga|embedded|firmware|pcb|asic|soc|semiconductor|silicon|microcontroller|stm32|esp32|risc[- ]?v|hardware|analog|mixed[- ]?signal|chip|tapeout|eda|iot|robotics|arduino|zynq|electrical|electronics)\b/i;
const EXCLUDE_TITLE_REGEX = /\b(geomatics|civil|structural|chemical|supply chain|procurement|logistics|sales|marketing|finance|human resources|\bhr\b|recruiter|legal|accounting|operations analyst|soc\s+analyst|security\s+operations|cyber\s*security|siem|pentest|penetration\s+test)\b/i;
const EVENT_INTENT_REGEX = /\b(hackathon|hack|contest|challenge|competition|workshop|webinar|summit|conference|symposium|bootcamp|fellowship|internship|intern|tapeout|shuttle|open[- ]?source|call for|register|registration|event|prize|student|release|announc)\b/i;

// Region detection regexes
const INDIA_REGEX = /\b(india|bengaluru|bangalore|hyderabad|noida|gurgaon|gurugram|delhi|new delhi|ncr|pune|chennai|mumbai|kolkata|ahmedabad|kochi|coimbatore|indore|jaipur|chandigarh|bhubaneswar|mysuru|trivandrum|thiruvananthapuram|iit|nit|iiit|bits|c2s|chipin|unstop|devfolio|internshala|naukri)\b/i;
const REMOTE_REGEX = /\b(remote|virtual|online|worldwide|work from home|wfh|anywhere)\b/i;

// ---------------- Helpers ----------------

function decodeEntities(str) {
  return String(str || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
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
  const s = String(text || '').toLowerCase();
  if (/\b(vlsi|rtl|verilog|systemverilog|vhdl|asic|tapeout|eda|soc|risc[- ]?v|verification|physical design|dft|sta)\b/.test(s)) {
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
  const s = String(text || '').toLowerCase();
  if (/\b(workshop|webinar|bootcamp|tutorial|training|seminar|course|summit|conference|symposium)\b/.test(s)) {
    return 'Workshops';
  }
  if (/\b(vlsi|rtl|verilog|systemverilog|asic|fpga|tapeout|eda|semiconductor|silicon|chip|risc[- ]?v|fossi)\b/.test(s)) {
    return 'VLSI';
  }
  if (/\b(embedded|firmware|iot|microcontroller|stm32|esp32|arduino|pcb|hardware|robotics)\b/.test(s)) {
    return 'Embedded';
  }
  return 'Hackathons';
}

function normalizeMode(location = '', text = '', explicitMode = '') {
  const explicit = String(explicitMode || '').toLowerCase();
  if (/hybrid/.test(explicit)) return 'hybrid';
  if (/online|virtual|remote/.test(explicit)) return 'online';
  if (/in[- ]?person|offline|on[- ]?site/.test(explicit)) return 'in-person';

  const combined = `${location} ${text}`;
  if (/\b(hybrid|online\s*(?:and|&|\/|\+)\s*(?:in[- ]?person|offline)|in[- ]?person\s*(?:and|&|\/|\+)\s*(?:online|virtual)|remote\s*\/\s*on[- ]?site|virtual\s*&\s*in[- ]?person)\b/i.test(combined)) {
    return 'hybrid';
  }
  if (/\b(online|virtual|remote|work from home|wfh|worldwide|anywhere|webinar|live stream)\b/i.test(combined)) {
    return 'online';
  }
  return 'in-person';
}

function normalizeDeadline(raw, periodFallback = '', now = new Date()) {
  const formatLocalDate = (dt) => {
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  const tryParse = (val) => {
    if (!val) return null;
    const s = String(val).trim();
    if (!s) return null;

    // Exact YYYY-MM-DD or leading ISO date (preserve local calendar date without TZ shift)
    const isoLead = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/);
    if (isoLead) {
      const y = Number(isoLead[1]);
      const m = Number(isoLead[2]);
      const d = Number(isoLead[3]);
      const dt = new Date(Date.UTC(y, m - 1, d));
      if (!Number.isNaN(dt.getTime()) && dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d) {
        return `${isoLead[1]}-${isoLead[2]}-${isoLead[3]}`;
      }
      return null;
    }

    // Relative phrasing from APIs like Devpost ("about 5 days left", "2 weeks left", "18 hours left")
    const rel = s.match(/\b(\d+)\s*(hour|hr|day|week|wk|month|mo)s?\s*(?:left|remaining)?\b/i);
    if (rel && /\b(left|remaining|to go)\b/i.test(s)) {
      const n = Number(rel[1]);
      const unit = rel[2].toLowerCase();
      const target = new Date(now.getTime());
      if (unit === 'hour' || unit === 'hr') target.setUTCHours(target.getUTCHours() + n);
      else if (unit === 'day') target.setUTCDate(target.getUTCDate() + n);
      else if (unit === 'week' || unit === 'wk') target.setUTCDate(target.getUTCDate() + n * 7);
      else if (unit === 'month' || unit === 'mo') target.setUTCMonth(target.getUTCMonth() + n);
      return target.toISOString().slice(0, 10);
    }

    // Date range like "Dec 01, 2026 - Jan 15, 2027" or "Jan 10 - 12, 2027"
    if (s.includes('-')) {
      const parts = s.split(/\s*[\u2013\u2014\-]\s*/);
      if (parts.length === 2) {
        const endPart = parts[1].trim();
        const yearMatch = s.match(/\b(20\d{2})\b/g);
        const lastYear = yearMatch ? yearMatch[yearMatch.length - 1] : String(now.getUTCFullYear());
        // Handle "Jan 10 - 12, 2027" where endPart lacks month
        const startMonth = parts[0].match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\b/i);
        let candidate = endPart;
        if (/^\d{1,2}(?:,\s*20\d{2})?$/.test(endPart) && startMonth) {
          candidate = `${startMonth[0]} ${endPart}`;
        }
        if (!/\b20\d{2}\b/.test(candidate)) candidate = `${candidate}, ${lastYear}`;
        const rangeDt = new Date(candidate);
        if (!Number.isNaN(rangeDt.getTime())) return formatLocalDate(rangeDt);
      }
    }

    // Generic parseable date string
    const dt = new Date(s);
    if (!Number.isNaN(dt.getTime())) {
      return formatLocalDate(dt);
    }
    return null;
  };

  return tryParse(raw) || tryParse(periodFallback) || null;
}

function normalizeCategory(item) {
  if (item.kind === 'internship') return 'internship';
  const title = String(item.title || '').toLowerCase();
  const platform = String(item.platform || '').toLowerCase();
  const cat = String(item.category || '').toLowerCase();
  const blob = `${title} ${String(item.summary || '').toLowerCase()} ${String(item.url || '').toLowerCase()}`;

  if (['devpost', 'devfolio', 'mlh', 'hackerearth', 'kaggle'].includes(platform)) return 'hackathon';
  if (cat === 'hackathon' || cat === 'hackathons') return 'hackathon';

  const isPureLearning = /\b(workshop|webinar|bootcamp|tutorial|seminar|symposium|conference|summit|expo)\b/.test(title);
  const hasHackKeyword = /\b(hackathon|hack|chipathon|buildathon|designathon|ideathon|contest|competition|challenge|tapeout|ctf)\b/.test(blob);
  if (hasHackKeyword && !isPureLearning) return 'hackathon';
  if (/\b(hackathon|chipathon|buildathon|designathon|ideathon)\b/.test(title)) return 'hackathon';
  return 'workshop';
}

function classifyRegion(location = '', text = '', mode = '') {
  const combined = `${location} ${text}`;
  if (INDIA_REGEX.test(combined)) return 'India';
  if (mode === 'online' || REMOTE_REGEX.test(combined)) return 'Remote';
  return 'Global';
}

function computeRelevanceScore(item) {
  const text = `${item.title || ''} ${item.org || ''} ${item.location || ''} ${item.summary || ''}`.toLowerCase();
  let score = 0;

  // Geographic priority (India tech hubs first, then India, then Remote)
  if (/\b(bengaluru|bangalore|hyderabad|noida|pune|chennai|delhi|new delhi|gurugram|gurgaon|mumbai)\b/.test(text)) {
    score += 28;
  } else if (item.region === 'India' || /\bindia\b/.test(text)) {
    score += 22;
  }
  if (item.region === 'Remote' || /\b(remote|online|virtual|wfh)\b/.test(text)) {
    score += 14;
  }

  // Core semiconductor / VLSI / RTL priority
  if (/\b(vlsi|asic|systemverilog|verilog|rtl|tapeout|physical design|dft|sta|design verification)\b/.test(text)) {
    score += 22;
  }
  if (/\b(fpga|vivado|zynq|hls)\b/.test(text)) {
    score += 18;
  }
  if (/\b(embedded|firmware|stm32|esp32|microcontroller|rtos|pcb)\b/.test(text)) {
    score += 16;
  }
  if (/\b(semiconductor|silicon|soc|risc[- ]?v|analog|mixed[- ]?signal|eda|chip)\b/.test(text)) {
    score += 12;
  }
  if (/\b(iot|robotics|hardware|arduino)\b/.test(text)) {
    score += 6;
  }

  // Trusted India/hardware source boost
  if (['Unstop', 'Devfolio', 'FOSSi', 'RISC-V', 'Tiny Tapeout', 'ChipIN / C2S', 'IEEE'].includes(item.platform)) {
    score += 8;
  }

  // Penalize noisy non-core titles slightly if still present
  if (EXCLUDE_TITLE_REGEX.test(item.title || '') && !CORE_ECE_REGEX.test(item.title || '')) {
    score -= 30;
  }

  return score;
}

function isRelevantHardwareTitle(title, fallbackHaystack) {
  if (EXCLUDE_TITLE_REGEX.test(title) && !CORE_ECE_REGEX.test(title)) return false;
  return CORE_ECE_REGEX.test(fallbackHaystack) || HW_REGEX.test(fallbackHaystack);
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
    const desc = decodeEntities(descMatch ? descMatch[2] : '').slice(0, 220);
    const pubRaw = decodeEntities(dateMatch ? dateMatch[2] : '');
    const parsedDate = pubRaw ? new Date(pubRaw) : null;
    const dateIso = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate.toISOString().slice(0, 10) : '';

    if (title && link) {
      items.push({ title, url: link, description: desc, date: dateIso });
    }
  }
  return items;
}

// Parse generic Markdown tables (`| col1 | col2 | ... |`) from curated GitHub READMEs
function parseMarkdownInternshipTable(md, sourceName, forceIndia = false) {
  const items = [];
  const lines = md.split(/\r?\n/);
  for (const line of lines) {
    if (!line.trim().startsWith('|') || line.includes('---')) continue;
    const cols = line.split('|').map((c) => c.trim()).filter((c, i, arr) => i > 0 && i < arr.length - 1);
    if (cols.length < 3) continue;

    // Skip header row
    const joinedHeader = cols.join(' ').toLowerCase();
    if (/\bcompany\b/.test(joinedHeader) && /\brole\b|\bposition\b|\btitle\b/.test(joinedHeader)) continue;

    // Find first HTTP link in the row (Markdown link or HTML href)
    const linkM = line.match(/href=["'](https?:\/\/[^"']+)["']/i) || line.match(/\((https?:\/\/[^)\s]+)\)/i);
    if (!linkM) continue;
    const url = linkM[1];
    if (/simplify\.jobs\/p\/|github\.com\/.*\/actions|img\.shields\.io/i.test(url)) continue;

    const cleanCols = cols.map((c) => decodeEntities(c.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')).replace(/\*\*|__/g, '').replace(/^[\u{1F195}\u{1F525}\u{1F680}\u{2B50}\u{2728}\s]+/u, '').trim());
    const company = cleanCols[0] || 'Company';
    const role = cleanCols[1] || cleanCols[0] || '';
    const location = cleanCols[2] || (forceIndia ? 'India' : 'Check posting');
    if (!role || role.length < 3) continue;

    const haystack = `${company} ${role} ${location}`;
    if (!isRelevantHardwareTitle(role, haystack)) continue;

    items.push({
      title: role.slice(0, 120),
      org: company.slice(0, 60),
      platform: 'GitHub Repo',
      kind: 'internship',
      category: 'Internships',
      track: classifyTrack(haystack),
      location: location.slice(0, 60),
      date: '',
      deadline: '',
      url,
      summary: sourceName,
      regionHint: forceIndia ? 'India' : '',
      modeHint: normalizeMode(location, `${role} ${company}`),
    });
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
        const loc = h.displayed_location?.location || 'Online';
        const haystack = `${h.title || ''} ${h.organization_name || ''} ${themes} ${loc}`;
        if (!HW_REGEX.test(haystack)) continue;
        collected.push({
          title: decodeEntities(h.title),
          org: decodeEntities(h.organization_name || 'Devpost'),
          platform: 'Devpost',
          kind: 'event',
          category: classifyEventCategory(haystack),
          track: classifyTrack(haystack),
          location: loc,
          date: h.submission_period_dates || '',
          deadline: normalizeDeadline(h.time_left_to_submission, h.submission_period_dates),
          url: h.url,
          summary: themes ? `Themes: ${themes}` : 'Open / upcoming hardware hackathon on Devpost.',
          modeHint: normalizeMode(loc, haystack),
        });
      }
    } catch (err) {
      console.warn(`[devpost] warning: ${err.message}`);
    }
  }
  return { name: 'Devpost Public API', ok, items: collected };
}

async function fetchUnstop() {
  const endpoints = [
    { kind: 'internship', url: 'https://unstop.com/api/public/opportunity/search-result?opportunity=internships&searchTerm=VLSI&per_page=20&page=1' },
    { kind: 'internship', url: 'https://unstop.com/api/public/opportunity/search-result?opportunity=internships&searchTerm=embedded&per_page=20&page=1' },
    { kind: 'event', url: 'https://unstop.com/api/public/opportunity/search-result?opportunity=hackathons&searchTerm=VLSI&per_page=20&page=1' },
    { kind: 'event', url: 'https://unstop.com/api/public/opportunity/search-result?opportunity=hackathons&searchTerm=embedded&per_page=20&page=1' },
    { kind: 'event', url: 'https://unstop.com/api/public/opportunity/search-result?opportunity=workshops&searchTerm=VLSI&per_page=15&page=1' },
  ];
  const collected = [];
  let ok = false;

  for (const ep of endpoints) {
    try {
      const res = await fetchWithTimeout(ep.url, {
        accept: 'application/json',
        headers: { Referer: 'https://unstop.com/' },
      });
      if (!res.ok) continue;
      const json = await res.json();
      const rows = json?.data?.data || json?.data || [];
      if (!Array.isArray(rows)) continue;
      ok = true;

      for (const row of rows) {
        const title = decodeEntities(row.title || row.name || '');
        if (!title) continue;
        const org = decodeEntities(row.organisation?.name || row.company_name || 'Unstop');
        const publicPath = row.public_url || '';
        const url = publicPath.startsWith('http')
          ? publicPath
          : publicPath
            ? `https://unstop.com/${publicPath.replace(/^\/+/, '')}`
            : '';
        if (!url) continue;

        const cityList = Array.isArray(row.jobDetail?.locations) ? row.jobDetail.locations.join(', ') : '';
        const regionType = row.region || row.type || '';
        const loc = cityList || (/online/i.test(regionType) ? 'Online (India)' : 'India');
        const haystack = `${title} ${org} ${loc} ${row.filters?.map((f) => f.name).join(' ') || ''}`;
        if (!HW_REGEX.test(haystack) && !/vlsi|embedded/i.test(ep.url)) continue;

        const endRaw = row.end_date || row.regnRequirements?.end_regn_dt || '';
        const deadline = normalizeDeadline(endRaw);
        const explicitMode = /hybrid/i.test(regionType)
          ? 'hybrid'
          : /online|virtual/i.test(regionType) || /online/i.test(loc)
            ? 'online'
            : /offline|in[- ]?person/i.test(regionType)
              ? 'in-person'
              : '';

        collected.push({
          title,
          org,
          platform: 'Unstop',
          kind: ep.kind,
          category: ep.kind === 'internship' ? 'internship' : classifyEventCategory(haystack),
          track: classifyTrack(haystack),
          location: loc,
          date: deadline || '',
          deadline,
          url,
          summary: ep.kind === 'internship' ? `Unstop internship · ${loc}` : `Unstop ${row.type || 'event'} · ${loc}`,
          regionHint: 'India',
          modeHint: normalizeMode(loc, haystack, explicitMode),
        });
      }
    } catch (err) {
      console.warn(`[unstop] warning: ${err.message}`);
    }
  }
  return { name: 'Unstop Public API', ok, items: collected };
}

async function fetchDevfolio() {
  const collected = [];
  let ok = false;

  try {
    const res = await fetchWithTimeout(
      'https://api.devfolio.co/api/hackathons?filter=application_open&page=1&limit=30',
      { accept: 'application/json' }
    );
    if (res.ok) {
      const data = await res.json();
      const rows = data?.result || data?.hackathons || (Array.isArray(data) ? data : []);
      if (Array.isArray(rows)) {
        ok = true;
        for (const h of rows) {
          const title = decodeEntities(h.name || h.title || '');
          const slug = h.slug || '';
          const url = h.hackathon_url || (slug ? `https://${slug}.devfolio.co` : '');
          if (!title || !url) continue;
          const desc = decodeEntities(h.tagline || h.desc || '');
          const loc = h.is_online ? 'Online' : decodeEntities(h.city || h.location || 'India');
          const haystack = `${title} ${desc} ${loc}`;
          // Include hardware/ECE/IoT hackathons, plus major India hackathons
          const isHw = HW_REGEX.test(haystack);
          const isIndia = INDIA_REGEX.test(haystack) || !h.country || /india/i.test(h.country);
          if (!isHw && !isIndia) continue;

          collected.push({
            title,
            org: 'Devfolio',
            platform: 'Devfolio',
            kind: 'event',
            category: isHw ? classifyEventCategory(haystack) : 'Hackathons',
            track: isHw ? classifyTrack(haystack) : 'Embedded',
            location: loc,
            date: String(h.starts_at || '').slice(0, 10),
            deadline: normalizeDeadline(h.ends_at),
            url,
            summary: desc || 'Open hackathon on Devfolio.',
            modeHint: h.is_online === true ? 'online' : normalizeMode(loc, haystack),
          });
        }
      }
    }
  } catch (err) {
    console.warn(`[devfolio] warning: ${err.message}`);
  }
  return { name: 'Devfolio Public API', ok, items: collected };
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

      const cards = body.match(/<div[^>]*class="[^"]*event[^"]*"[\s\S]*?<\/div>\s*<\/div>/gi) || [];
      for (const card of cards) {
        const linkM = card.match(/href="(https:\/\/[^"]+)"/i);
        const nameM = card.match(/<h3[^>]*class="[^"]*event-name[^"]*"[^>]*>([\s\S]*?)<\/h3>/i);
        const dateM = card.match(/<p[^>]*class="[^"]*event-date[^"]*"[^>]*>([\s\S]*?)<\/p>/i);
        const locM = card.match(/<div[^>]*class="[^"]*event-location[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
        if (!linkM || !nameM) continue;
        const title = decodeEntities(nameM[1]);
        const loc = decodeEntities(locM ? locM[1] : 'Global');
        const haystack = `${title} ${loc} hackathon`;
        if (!HW_REGEX.test(haystack) && !INDIA_REGEX.test(haystack)) continue;
        collected.push({
          title,
          org: 'MLH',
          platform: 'MLH',
          kind: 'event',
          category: 'Hackathons',
          track: classifyTrack(haystack),
          location: loc,
          date: decodeEntities(dateM ? dateM[1] : ''),
          deadline: normalizeDeadline(decodeEntities(dateM ? dateM[1] : '')),
          url: linkM[1],
          summary: 'Official Major League Hacking season event.',
          modeHint: normalizeMode(loc, haystack),
        });
      }
      if (collected.length > 0) break;
    } catch (err) {
      console.warn(`[mlh] warning: ${err.message}`);
    }
  }
  return { name: 'MLH Events', ok, items: collected };
}

async function fetchHardwareNewsFeeds() {
  const feeds = [
    { name: 'FOSSi Foundation', platform: 'FOSSi', url: 'https://fossi-foundation.org/feed.xml', trust: true },
    { name: 'RISC-V International', platform: 'RISC-V', url: 'https://riscv.org/feed/', trust: true },
    { name: 'RISC-V Blog', platform: 'RISC-V', url: 'https://riscv.org/blog/feed/', trust: true },
    { name: 'Tiny Tapeout', platform: 'Tiny Tapeout', url: 'https://tinytapeout.com/feed.xml', trust: true },
    { name: 'IEEE Spectrum', platform: 'IEEE', url: 'https://spectrum.ieee.org/feeds/feed.rss', trust: false },
    { name: 'Hackaday', platform: 'Hackaday', url: 'https://hackaday.com/blog/feed/', trust: false },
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
        const matches = feed.trust
          ? (EVENT_INTENT_REGEX.test(haystack) || /\b(shuttle|tapeout|workshop|summit|conference|meetup|student|gsoc|lfx)\b/i.test(haystack))
          : (HW_REGEX.test(haystack) && EVENT_INTENT_REGEX.test(haystack));
        if (!matches) continue;

        collected.push({
          title: item.title,
          org: feed.name,
          platform: feed.platform,
          kind: /\bintern(ship)?\b/i.test(haystack) ? 'internship' : 'event',
          category: classifyEventCategory(haystack),
          track: classifyTrack(haystack),
          location: INDIA_REGEX.test(haystack) ? 'India' : 'Online / Global',
          date: item.date,
          deadline: '',
          url: item.url,
          summary: item.description || `${feed.name} update.`,
        });
      }
    } catch (err) {
      console.warn(`[rss:${feed.name}] warning: ${err.message}`);
    }
  }

  // ChipIN / C2S India Programme (safe HTML check — no RSS feed officially exposed)
  try {
    const res = await fetchWithTimeout('https://www.c2s.gov.in/', { accept: 'text/html' });
    if (res.ok) {
      okCount++;
      const html = await res.text();
      if (/workshop|training|hackathon|internship|fdp|bootcamp|chips to startup/i.test(html)) {
        collected.push({
          title: 'ChipIN / C2S Programme — Semiconductor & EDA Portal',
          org: 'MeitY C2S / ChipIN Centre',
          platform: 'ChipIN / C2S',
          kind: 'event',
          category: 'Workshops',
          track: 'VLSI / RTL',
          location: 'India',
          date: new Date().toISOString().slice(0, 10),
          deadline: '',
          url: 'https://www.c2s.gov.in/',
          summary: 'Official India Chips to Startup (C2S) training, workshops & EDA access updates.',
          regionHint: 'India',
        });
      }
    }
  } catch (err) {
    console.warn(`[c2s] warning: ${err.message}`);
  }

  return { name: 'FOSSi / RISC-V / ChipIN / IEEE / Hackaday Feeds', ok: okCount > 0, items: collected };
}

async function fetchGitHubInternships() {
  const jsonRepos = [
    { name: 'SimplifyJobs Summer 2027', url: 'https://raw.githubusercontent.com/SimplifyJobs/Summer2027-Internships/dev/.github/scripts/listings.json' },
    { name: 'SimplifyJobs Summer 2026', url: 'https://raw.githubusercontent.com/SimplifyJobs/Summer2026-Internships/dev/.github/scripts/listings.json' },
    { name: 'vanshb03 Summer 2026', url: 'https://raw.githubusercontent.com/vanshb03/Summer2026-Internship/dev/.github/scripts/listings.json' },
    { name: 'SimplifyJobs New Grad', url: 'https://raw.githubusercontent.com/SimplifyJobs/New-Grad-Positions/dev/.github/scripts/listings.json' },
  ];

  const mdRepos = [
    { name: 'India Internships & Fresher Jobs', url: 'https://raw.githubusercontent.com/Paulie-Aditya/india-internships-and-fresher-jobs/main/README.md', forceIndia: true },
    { name: 'Hardware Internships 2027', url: 'https://raw.githubusercontent.com/zagaris/hardware-internships-2027/main/README.md', forceIndia: false },
    { name: 'Resumax Tech Internships', url: 'https://raw.githubusercontent.com/resumax/tech-internships/main/README.md', forceIndia: false },
  ];

  const collected = [];
  let okCount = 0;

  // Structured JSON repos
  for (const src of jsonRepos) {
    try {
      const res = await fetchWithTimeout(src.url, { accept: 'application/json' });
      if (!res.ok) continue;
      const listings = await res.json();
      if (!Array.isArray(listings)) continue;
      okCount++;

      const matches = [];
      for (const item of listings) {
        if (item.active === false || item.is_visible === false) continue;
        const category = String(item.category || '');
        const title = String(item.title || '');
        const company = String(item.company_name || '');
        const locs = Array.isArray(item.locations) ? item.locations.slice(0, 3).join(', ') : '';
        const haystack = `${title} ${company} ${category} ${locs}`;
        const isHwCategory = /hardware|embedded|semiconductor|silicon|asic|fpga|vlsi|electrical/i.test(category);
        if (!isHwCategory && !isRelevantHardwareTitle(title, haystack)) continue;
        if (EXCLUDE_TITLE_REGEX.test(title) && !CORE_ECE_REGEX.test(title)) continue;
        if (!item.url) continue;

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
      collected.push(...matches.slice(0, 35));
    } catch (err) {
      console.warn(`[github-json:${src.name}] warning: ${err.message}`);
    }
  }

  // Markdown table repos (India off-campus + 2027 hardware)
  for (const src of mdRepos) {
    try {
      const res = await fetchWithTimeout(src.url, { accept: 'text/plain, text/markdown' });
      if (!res.ok) continue;
      const md = await res.text();
      okCount++;
      const parsed = parseMarkdownInternshipTable(md, src.name, src.forceIndia);
      collected.push(...parsed.slice(0, 30));
    } catch (err) {
      console.warn(`[github-md:${src.name}] warning: ${err.message}`);
    }
  }

  return { name: 'Global & India GitHub Internship Repos', ok: okCount > 0, items: collected };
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
    if ([400, 403, 405, 501].includes(headRes.status)) {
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

function isExpiredDeadline(deadlineIso, todayIso) {
  if (!deadlineIso || !/^\d{4}-\d{2}-\d{2}$/.test(deadlineIso)) return false;
  return deadlineIso < todayIso;
}

function makeContentKey(item) {
  const org = String(item.org || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const title = String(item.title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return `${item.kind || 'event'}::${org}::${title}`;
}

// ---------------- Main ----------------

async function main() {
  console.log('[SiliconPulse] Starting India-first live opportunity fetch...');

  const results = await Promise.all([
    fetchDevpost(),
    fetchUnstop(),
    fetchDevfolio(),
    fetchMLH(),
    fetchHardwareNewsFeeds(),
    fetchGitHubInternships(),
  ]);

  const sourcesMeta = {};
  const rawItems = [];
  for (const r of results) {
    sourcesMeta[r.name] = { ok: r.ok, matched: r.items.length };
    rawItems.push(...r.items);
    console.log(`  - ${r.name}: ok=${r.ok}, matched=${r.items.length}`);
  }

  // Deduplicate by normalized URL, normalize schema fields, drop expired deadlines, attach region + score
  const runFetchedAt = new Date().toISOString();
  const todayIso = runFetchedAt.slice(0, 10);
  const seen = new Set();
  const candidates = [];
  let droppedExpired = 0;
  for (const item of rawItems) {
    const norm = normalizeUrl(item.url);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);

    const textBlob = `${item.title || ''} ${item.org || ''} ${item.summary || ''}`;
    const mode = item.modeHint || normalizeMode(item.location, textBlob);
    const region = item.regionHint || classifyRegion(item.location, textBlob, mode);
    const category = normalizeCategory(item);
    const deadline = normalizeDeadline(item.deadline);

    if (isExpiredDeadline(deadline, todayIso)) {
      droppedExpired++;
      continue;
    }

    const enriched = {
      ...item,
      url: norm,
      category,
      mode,
      region,
      deadline,
      fetchedAt: runFetchedAt,
    };
    delete enriched.regionHint;
    delete enriched.modeHint;
    enriched.score = computeRelevanceScore(enriched);
    candidates.push(enriched);
  }

  // Sort by score DESC, then freshest deadline/date DESC before org+title dedupe so the newest listing wins
  candidates.sort((a, b) => (b.score - a.score) || ((b.deadline || b.date || '').localeCompare(a.deadline || a.date || '')));

  const seenContent = new Set();
  const deduped = [];
  let droppedDupes = 0;
  for (const item of candidates) {
    const contentKey = makeContentKey(item);
    if (contentKey.length > 10 && seenContent.has(contentKey)) {
      droppedDupes++;
      continue;
    }
    seenContent.add(contentKey);
    deduped.push(item);
  }
  console.log(`[SiliconPulse] Active deduplicated candidates: ${deduped.length} (dropped ${droppedExpired} expired, ${droppedDupes} org+title dupes)`);

  // Cap verification batch cleanly at top 140 highest-scoring candidates so CI stays fast
  const toVerify = deduped.slice(0, 140);
  const verified = await filterVerified(toVerify);
  console.log(`[SiliconPulse] Verified HTTP 200 items: ${verified.length}`);

  const sortByScoreThenDate = (a, b) => (b.score - a.score) || (b.date || '').localeCompare(a.date || '');

  const internships = verified
    .filter((x) => x.kind === 'internship')
    .sort(sortByScoreThenDate)
    .slice(0, MAX_INTERNSHIPS);

  const events = verified
    .filter((x) => x.kind === 'event')
    .sort(sortByScoreThenDate)
    .slice(0, MAX_EVENTS);

  // Guard: do not clobber existing verified data on total transient outage
  if (verified.length === 0 && fs.existsSync(OUT_PATH)) {
    try {
      const existing = JSON.parse(fs.readFileSync(OUT_PATH, 'utf8'));
      if ((existing.internships?.length || 0) + (existing.events?.length || 0) > 0) {
        console.log('[SiliconPulse] 0 new verified items — keeping previous verified file intact.');
        return;
      }
    } catch {
      // Proceed to write fresh output
    }
  }

  const output = {
    updatedAt: runFetchedAt,
    stats: {
      fetchedSources: results.filter((r) => r.ok).length,
      totalSources: results.length,
      matched: deduped.length,
      droppedExpired,
      droppedDupes,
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
