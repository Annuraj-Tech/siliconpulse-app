/* SiliconPulse — Local-first responsive PWA for Annuraj */

const STORAGE_KEYS = {
  prefs: 'sp_prefs_v1',
  roles: 'sp_roles_v1',
  ghCache: 'sp_gh_cache_v1',
  ghEtags: 'sp_gh_etags_v1',
  ideaIdx: 'sp_idea_idx_v1'
};

const DEFAULT_PREFS = {
  username: 'Annuraj-Tech',
  token: '',
  theme: 'system',
  jobTime: '09:00',
  pushTime: '21:00',
  alertsEnabled: false,
  quickLinks: {
    github: 'https://github.com/Annuraj-Tech',
    linkedin: 'https://www.linkedin.com/in/annuraj',
    resume: '',
    email: 'annuraj0524@gmail.com'
  }
};

const QUICK_LINK_LABELS = {
  github: 'GitHub URL',
  linkedin: 'LinkedIn URL',
  resume: 'Resume link',
  email: 'Email'
};

const STATUS_CYCLE = ['Saved', 'Applied', 'Interview', 'Offer'];

let state = {
  prefs: loadJSON(STORAGE_KEYS.prefs, DEFAULT_PREFS),
  roles: loadJSON(STORAGE_KEYS.roles, []),
  feeds: { platforms: [], portals: [], hackathonFeeds: [], flagshipHackathons: [], eventFeeds: [], flagshipEvents: [], ideas: [] },
  live: { updatedAt: null, internships: [], events: [] },
  activeTrack: 'All',
  activeWindow: 'day',
  jobsQuery: '',
  jobsRegion: 'All',
  jobsSort: 'relevance',
  activeHackCat: 'All',
  hackQuery: '',
  hackMode: 'All',
  hackStatus: 'All',
  hackSort: 'relevance',
  activeEventCat: 'All',
  activeStatus: 'All',
  lastGhMode: 'syncing',
  lastGhStreak: 0,
  deferredInstallPrompt: null,
  lastNotifiedKey: ''
};

// ---------------- Haptics (Micro-tactile feedback) ----------------
function haptic(ms = 8) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // Ignore on browsers without vibration API
  }
}

// ---------------- Helpers ----------------
function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : (Array.isArray(fallback) ? [] : { ...fallback });
  } catch {
    return Array.isArray(fallback) ? [] : { ...fallback };
  }
}

function loadArray(key) {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

state.roles = loadArray(STORAGE_KEYS.roles);
state.prefs.quickLinks = {
  ...DEFAULT_PREFS.quickLinks,
  ...(state.prefs.quickLinks && typeof state.prefs.quickLinks === 'object' ? state.prefs.quickLinks : {})
};

function savePrefs() {
  localStorage.setItem(STORAGE_KEYS.prefs, JSON.stringify(state.prefs));
}

function saveRoles() {
  localStorage.setItem(STORAGE_KEYS.roles, JSON.stringify(state.roles));
}

function localDateKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function escapeHTML(str = '') {
  return String(str).replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

function safeUrl(raw) {
  if (!raw) return '';
  try {
    const u = new URL(String(raw).trim(), window.location.href);
    return (u.protocol === 'https:' || u.protocol === 'http:') ? u.href : '';
  } catch {
    return '';
  }
}

function showToast(msg, options = {}) {
  const el = document.getElementById('toast');
  const { duration = 2400, actionLabel = '', onAction = null } = options;

  clearTimeout(showToast._t);
  clearTimeout(showToast._hideT);
  el.textContent = '';

  const textSpan = document.createElement('span');
  textSpan.className = 'toast-msg';
  textSpan.textContent = msg;
  el.appendChild(textSpan);

  const hideToast = () => {
    clearTimeout(showToast._t);
    clearTimeout(showToast._hideT);
    el.classList.remove('show');
    showToast._hideT = setTimeout(() => {
      el.classList.add('hidden');
      el.classList.remove('has-action');
    }, 260);
  };

  if (actionLabel && typeof onAction === 'function') {
    el.classList.add('has-action');
    const actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'toast-action';
    actionBtn.textContent = actionLabel;
    actionBtn.addEventListener('click', () => {
      hideToast();
      onAction();
    });
    el.appendChild(actionBtn);
  } else {
    el.classList.remove('has-action');
  }

  el.classList.remove('hidden');
  requestAnimationFrame(() => el.classList.add('show'));
  showToast._t = setTimeout(hideToast, duration);
}

// ---------------- OriginOS 6 Live Status Pill ----------------
function updateLivePill(mode, streak = state.lastGhStreak) {
  const pill = document.getElementById('liveStatusPill');
  const label = document.getElementById('livePillLabel');
  const meta = document.getElementById('livePillMeta');
  if (!pill || !label || !meta) return;

  state.lastGhMode = mode;
  state.lastGhStreak = streak;
  pill.classList.remove('ok', 'warn', 'offline', 'syncing');

  const now = new Date();
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  const diffMin = Math.max(0, Math.floor((midnight - now) / 60000));
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;

  if (mode === 'ok') {
    pill.classList.add('ok');
    label.textContent = 'Streak Active';
    meta.textContent = `${streak}d`;
  } else if (mode === 'warn') {
    pill.classList.add('warn');
    label.textContent = 'Push Needed Before Midnight';
    meta.textContent = `${h}h ${m}m`;
  } else if (mode === 'offline') {
    pill.classList.add('offline');
    label.textContent = 'Offline Cached';
    meta.textContent = streak > 0 ? `${streak}d` : '';
  } else {
    pill.classList.add('syncing');
    label.textContent = 'Syncing GitHub';
    meta.textContent = '';
  }

  // Mirror status inside desktop left sidebar
  const sidePill = document.getElementById('sidebarStatusPill');
  const sideLabel = document.getElementById('sidebarLiveLabel');
  if (sidePill && sideLabel) {
    sidePill.classList.remove('ok', 'warn', 'offline', 'syncing');
    sidePill.classList.add(mode === 'ok' ? 'ok' : mode === 'warn' ? 'warn' : mode === 'offline' ? 'offline' : 'syncing');
    sideLabel.textContent = mode === 'ok'
      ? `Streak Active · ${streak}d`
      : mode === 'warn'
        ? `Push Due · ${h}h ${m}m`
        : mode === 'offline'
          ? (streak > 0 ? `Offline · ${streak}d` : 'Offline Cached')
          : 'Syncing GitHub';
  }
}

// ---------------- Theme ----------------
function applyTheme(choice) {
  state.prefs.theme = choice;
  savePrefs();
  document.documentElement.setAttribute('data-theme', choice);

  const isDark = choice === 'dark' ||
    (choice === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);

  document.getElementById('themeColorMeta').setAttribute('content', isDark ? '#0b1120' : '#f6f7fb');

  // Update top-bar & desktop sidebar theme icons
  const iconSvg = isDark
    ? '<circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/>'
    : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>';
  document.getElementById('themeIcon').innerHTML = iconSvg;
  const sideIcon = document.getElementById('sidebarThemeIcon');
  const sideLabel = document.getElementById('sidebarThemeLabel');
  if (sideIcon) sideIcon.innerHTML = iconSvg;
  if (sideLabel) sideLabel.textContent = isDark ? 'Light' : 'Dark';

  document.querySelectorAll('#themeSegmented .seg').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.themeChoice === choice);
  });
}

// ---------------- Navigation ----------------
function switchTab(tabId) {
  const current = document.querySelector('.tab-panel.active');
  if (current && current.id !== tabId) haptic(8);
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === tabId));
  document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabId));
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ---------------- Greeting & Countdown ----------------
function updateHeaderAndCountdown() {
  const now = new Date();
  const hr = now.getHours();
  const greet = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  document.getElementById('greetingText').textContent = `${greet}, Annuraj`;
  const dateText = now.toLocaleDateString('en-IN', {
    weekday: 'short', day: 'numeric', month: 'short'
  });
  document.getElementById('dateSub').textContent = dateText;
  const sideDate = document.getElementById('sidebarDateSub');
  if (sideDate) sideDate.textContent = dateText;

  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  const diffMin = Math.max(0, Math.floor((midnight - now) / 60000));
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  document.getElementById('ghCountdown').textContent = `${h}h ${m}m`;
  if (state.lastGhMode === 'warn') updateLivePill('warn', state.lastGhStreak);

  document.getElementById('remJobTimeLabel').textContent = state.prefs.jobTime;
  document.getElementById('remPushTimeLabel').textContent = state.prefs.pushTime;
  document.getElementById('ghUserLabel').textContent = `@${state.prefs.username}`;
  document.getElementById('ghProfileLink').href = `https://github.com/${encodeURIComponent(state.prefs.username)}`;
}

// ---------------- GitHub Live Tracking (ETag + Optional PAT + 28d SVG) ----------------
function loadEtags() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.ghEtags) || '{}') || {};
  } catch {
    return {};
  }
}

function saveEtags(etags) {
  localStorage.setItem(STORAGE_KEYS.ghEtags, JSON.stringify(etags));
}

function clearGitHubEtags() {
  localStorage.removeItem(STORAGE_KEYS.ghEtags);
}

function updatePatStatusLabel() {
  const el = document.getElementById('patStatusNote');
  if (!el) return;
  if (state.prefs.token) {
    el.innerHTML = '<strong>PAT saved locally</strong> — using authenticated endpoint (<strong>5,000 req/hr</strong> + private repo pushes included). Stored strictly in <code>localStorage</code>.';
  } else {
    el.innerHTML = 'No token set (<strong>60 req/hr</strong> public API, ETag <code>304</code> saves quota). Optional PAT stays strictly in <code>localStorage</code> and enables private repo streak counts.';
  }
}

function computePushStats(events) {
  const activeTypes = new Set(['PushEvent', 'CreateEvent', 'PullRequestEvent', 'ReleaseEvent']);
  const dayCounts = {};
  const daySet = new Set();
  const todayKey = localDateKey();
  let todayPushes = 0;

  const recent = [];
  for (const ev of events) {
    if (!ev.created_at) continue;
    const d = new Date(ev.created_at);
    const k = localDateKey(d);
    if (activeTypes.has(ev.type)) {
      daySet.add(k);
      let delta = 1;
      if (ev.type === 'PushEvent') {
        delta = (ev.payload && Array.isArray(ev.payload.commits)) ? Math.max(1, ev.payload.commits.length) : 1;
      }
      dayCounts[k] = (dayCounts[k] || 0) + delta;
      if ((ev.type === 'PushEvent' || ev.type === 'CreateEvent') && k === todayKey) {
        todayPushes += delta;
      }
    }
    if (recent.length < 6 && (ev.type === 'PushEvent' || ev.type === 'CreateEvent')) {
      const repoName = ev.repo ? ev.repo.name.split('/').pop() : 'repo';
      let detail = ev.type === 'CreateEvent'
        ? `Created ${ev.payload?.ref_type || 'repository'}`
        : `Pushed commit${(ev.payload?.commits?.length || 1) > 1 ? 's' : ''}`;
      if (ev.type === 'PushEvent' && ev.payload?.commits?.[0]?.message) {
        detail = ev.payload.commits[0].message.split('\n')[0];
      }
      recent.push({
        repo: repoName,
        url: `https://github.com/${ev.repo?.name || state.prefs.username}`,
        detail: ev.public === false ? `🔒 ${detail}` : detail,
        time: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ' · ' +
              d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })
      });
    }
  }

  // Consecutive streak ending today (or yesterday if not pushed yet today)
  let streak = 0;
  const cursor = new Date();
  if (!daySet.has(localDateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (daySet.has(localDateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  // Build 28-day activity series (oldest -> today)
  const days28 = [];
  for (let offset = 27; offset >= 0; offset--) {
    const dt = new Date();
    dt.setDate(dt.getDate() - offset);
    const key = localDateKey(dt);
    days28.push({
      key,
      label: dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
      count: dayCounts[key] || 0,
      isToday: offset === 0
    });
  }

  return { pushedToday: daySet.has(todayKey), todayPushes, streak, recent, days28 };
}

function renderActivityHeatmap(days28 = []) {
  const wrap = document.getElementById('activityHeatmap');
  const summary = document.getElementById('heatmapSummary');
  if (!wrap || !summary) return;

  if (!days28.length) {
    wrap.innerHTML = '<p class="muted small empty-msg">No event timestamps yet — pull down to sync.</p>';
    summary.textContent = '—';
    return;
  }

  const total = days28.reduce((acc, d) => acc + d.count, 0);
  const activeDays = days28.filter((d) => d.count > 0).length;
  const maxVal = Math.max(1, ...days28.map((d) => d.count));
  summary.textContent = `${total} actions · ${activeDays}/28d active`;

  const W = 336;
  const H = 64;
  const gap = 3;
  const barW = (W - gap * 27) / 28;
  const minH = 5;
  const maxH = H - 8;

  const bars = days28.map((d, i) => {
    const x = i * (barW + gap);
    const h = d.count === 0 ? minH : Math.max(11, Math.round((d.count / maxVal) * maxH));
    const y = H - h - 2;
    let lvl = 'hm-l0';
    if (d.count > 0) {
      const r = d.count / maxVal;
      lvl = r > 0.75 ? 'hm-l4' : r > 0.45 ? 'hm-l3' : r > 0.2 ? 'hm-l2' : 'hm-l1';
    }
    const ring = d.isToday
      ? `<rect x="${(x - 1).toFixed(1)}" y="${(y - 1).toFixed(1)}" width="${(barW + 2).toFixed(1)}" height="${(h + 2).toFixed(1)}" rx="3.5" class="hm-today-ring"/>`
      : '';
    return `<g class="hm-bar" data-hm-label="${escapeHTML(d.label)}" data-hm-count="${d.count}">
      <rect x="${x.toFixed(1)}" y="${y}" width="${barW.toFixed(1)}" height="${h}" rx="2.6" class="${lvl}">
        <title>${escapeHTML(d.label)}: ${d.count} action${d.count === 1 ? '' : 's'}</title>
      </rect>${ring}
    </g>`;
  }).join('');

  wrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${bars}</svg>`;
  wrap.querySelectorAll('.hm-bar').forEach((g) => {
    g.addEventListener('click', () => {
      haptic(8);
      const cnt = Number(g.dataset.hmCount);
      showToast(`${g.dataset.hmLabel} · ${cnt} push action${cnt === 1 ? '' : 's'}`);
    });
  });
}

function renderGitHubData(user, stats, meta = {}) {
  const { fromCache = false, notModified = false, remaining = null, limit = null, authMode = false } = meta;
  const pill = document.getElementById('ghStatusPill');
  const ring = document.getElementById('ghStatusRing');
  const headline = document.getElementById('ghHeadline');
  const sub = document.getElementById('ghSubtext');

  pill.className = 'pill ' + (stats.pushedToday ? 'ok' : 'warn');
  pill.textContent = stats.pushedToday ? '✓ Pushed Today' : '• Push Pending';

  ring.className = 'status-ring ' + (stats.pushedToday ? 'ok' : 'warn');
  document.getElementById('ghStreakNum').textContent = String(stats.streak);
  const streakStat = document.getElementById('ghStreakStat');
  if (streakStat) streakStat.textContent = String(stats.streak);
  document.getElementById('ghTodayCount').textContent = String(stats.todayPushes);
  document.getElementById('ghRepoCount').textContent = user?.public_repos ?? '—';

  if (stats.pushedToday) {
    headline.textContent = 'Streak secured for today';
    sub.textContent = `Nice work! ${stats.todayPushes} push action${stats.todayPushes === 1 ? '' : 's'} logged today${authMode ? ' (incl. private)' : ''}.`;
  } else {
    headline.textContent = 'No push yet today';
    sub.textContent = 'Commit one RTL block, testbench, or doc update before midnight.';
  }

  const quotaStr = (remaining !== null && limit !== null) ? ` · Quota ${remaining}/${limit}` : '';
  const modeStr = authMode ? 'PAT' : 'Public';
  if (fromCache) {
    document.getElementById('ghSyncNote').textContent = `Offline cached data${quotaStr}. Pull down when back online.`;
  } else if (notModified) {
    document.getElementById('ghSyncNote').textContent = `304 Not Modified (quota saved!) · ${modeStr}${quotaStr}`;
  } else {
    document.getElementById('ghSyncNote').textContent = `Live sync OK · ${modeStr} events${quotaStr}`;
  }

  // Morph OriginOS Live Status Pill
  if (fromCache) {
    updateLivePill('offline', stats.streak);
  } else {
    updateLivePill(stats.pushedToday ? 'ok' : 'warn', stats.streak);
  }

  renderActivityHeatmap(stats.days28 || []);

  const list = document.getElementById('recentEventsList');
  if (!stats.recent.length) {
    list.innerHTML = '<p class="muted small empty-msg">No recent push events found.</p>';
    return;
  }
  list.innerHTML = stats.recent.map((item) => `
    <a class="list-item" href="${escapeHTML(safeUrl(item.url) || '#')}" target="_blank" rel="noopener noreferrer">
      <div class="list-item-main">
        <strong>${escapeHTML(item.repo)}</strong>
        <span>${escapeHTML(item.detail)} · ${escapeHTML(item.time)}</span>
      </div>
      <span class="chevron">↗</span>
    </a>
  `).join('');
}

async function fetchWithEtag(url, etag, token) {
  const headers = { Accept: 'application/vnd.github+json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (etag) headers['If-None-Match'] = etag;
  const res = await fetch(url, { headers });
  const remaining = res.headers.get('X-RateLimit-Remaining');
  const limit = res.headers.get('X-RateLimit-Limit');
  const newEtag = res.headers.get('ETag');
  if (res.status === 304) {
    return { status: 304, data: null, etag: newEtag || etag, remaining, limit };
  }
  if (!res.ok) {
    const err = new Error(`GitHub API HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return { status: res.status, data: await res.json(), etag: newEtag, remaining, limit };
}

async function fetchGitHub(forceToast = false) {
  const btn = document.getElementById('refreshBtn');
  const sideBtn = document.getElementById('sidebarRefreshBtn');
  btn.classList.add('spinning');
  if (sideBtn) sideBtn.classList.add('spinning');
  if (state.lastGhMode === 'syncing') updateLivePill('syncing', 0);

  const rawUser = state.prefs.username.trim() || 'Annuraj-Tech';
  const username = encodeURIComponent(rawUser);
  const token = (state.prefs.token || '').trim();
  const authMode = Boolean(token);
  const eventsEndpoint = authMode
    ? `https://api.github.com/users/${username}/events?per_page=100`
    : `https://api.github.com/users/${username}/events/public?per_page=100`;

  const etags = loadEtags();
  let cached = null;
  try {
    const cachedRaw = localStorage.getItem(STORAGE_KEYS.ghCache);
    cached = cachedRaw ? JSON.parse(cachedRaw) : null;
  } catch {
    cached = null;
  }
  const canUseEtag = Boolean(cached && cached.username === rawUser && cached.authMode === authMode);

  try {
    const [uRes, eRes] = await Promise.all([
      fetchWithEtag(`https://api.github.com/users/${username}`, canUseEtag ? etags.user : null, token),
      fetchWithEtag(eventsEndpoint, canUseEtag ? etags.events : null, token)
    ]);

    const user = uRes.status === 304 ? cached?.user : uRes.data;
    const events = eRes.status === 304 ? cached?.events : (Array.isArray(eRes.data) ? eRes.data : []);
    if (!user || !Array.isArray(events)) {
      clearGitHubEtags();
      throw new Error('Cache miss on 304');
    }

    const bothNotModified = uRes.status === 304 && eRes.status === 304;
    const stats = bothNotModified && cached?.stats?.days28
      ? cached.stats
      : computePushStats(events);

    const remaining = eRes.remaining ?? uRes.remaining ?? cached?.remaining ?? null;
    const limit = eRes.limit ?? uRes.limit ?? cached?.limit ?? null;

    saveEtags({ user: uRes.etag || '', events: eRes.etag || '' });
    localStorage.setItem(STORAGE_KEYS.ghCache, JSON.stringify({
      username: rawUser,
      authMode,
      user,
      events,
      stats,
      remaining,
      limit,
      ts: Date.now()
    }));

    renderGitHubData(user, stats, {
      fromCache: false,
      notModified: bothNotModified,
      remaining,
      limit,
      authMode
    });

    if (forceToast) {
      showToast(bothNotModified ? 'Up to date (304 · quota saved)' : 'GitHub status synced');
    }
  } catch (err) {
    if (err.status === 401) {
      showToast('Invalid GitHub token — check Settings');
    } else if (err.status === 403 && forceToast) {
      showToast('Rate limit hit — add a PAT in Settings');
    }
    if (cached && cached.stats) {
      renderGitHubData(cached.user, cached.stats, {
        fromCache: true,
        remaining: cached.remaining ?? null,
        limit: cached.limit ?? null,
        authMode: Boolean(cached.authMode)
      });
      if (forceToast && err.status !== 401 && err.status !== 403) {
        showToast('Offline — showing cached data');
      }
    } else {
      updateLivePill('offline', 0);
      document.getElementById('ghStatusPill').textContent = 'Offline';
      document.getElementById('ghHeadline').textContent = 'Could not reach GitHub';
      document.getElementById('ghSubtext').textContent = 'Check your connection or rate limit and pull down to retry.';
      document.getElementById('recentEventsList').innerHTML = '<p class="muted small empty-msg">Unavailable offline.</p>';
      renderActivityHeatmap([]);
    }
  } finally {
    btn.classList.remove('spinning');
    const sideBtn = document.getElementById('sidebarRefreshBtn');
    if (sideBtn) sideBtn.classList.remove('spinning');
  }
}

// ---------------- Daily Ideas ----------------
function renderIdea(shuffle = false) {
  const ideas = state.feeds.ideas;
  if (!ideas.length) return;
  let idx;
  if (shuffle) {
    const prev = Number(localStorage.getItem(STORAGE_KEYS.ideaIdx) || 0);
    idx = (prev + 1 + Math.floor(Math.random() * (ideas.length - 1))) % ideas.length;
    localStorage.setItem(STORAGE_KEYS.ideaIdx, String(idx));
  } else {
    const saved = localStorage.getItem(STORAGE_KEYS.ideaIdx);
    const daySeed = Math.floor(Date.now() / 86400000) % ideas.length;
    idx = saved !== null ? Number(saved) % ideas.length : daySeed;
  }
  const idea = ideas[idx];
  document.getElementById('ideaTrack').textContent = idea.track;
  document.getElementById('ideaTitle').textContent = idea.title;
  document.getElementById('ideaDesc').textContent = idea.desc;
}

// ---------------- Unified Search, Filter & Sort Helpers ----------------
function debounce(fn, wait = 150) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

function getItemSearchText(item) {
  return [
    item.title, item.name, item.org, item.company,
    item.platform, item.badge, item.track, item.category,
    item.type, item.summary, item.subtitle, item.focus,
    item.location, item.region, item.mode, item.url
  ].filter(Boolean).join(' ').toLowerCase();
}

function matchesSearch(item, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  const hay = getItemSearchText(item);
  const tokens = q.split(/\s+/).filter(Boolean);
  return tokens.every((tok) => hay.includes(tok));
}

function inferStaticRegionTags(item) {
  const text = getItemSearchText(item);
  const tags = new Set();
  const isIndiaPlatform = /\b(india|unstop|internshala|naukri|indeed india|c2s|chipin|sih)\b/.test(text);
  const isGlobalPortal = /\b(texas instruments|qualcomm|intel|amd|nxp|stmicroelectronics|infineon|analog devices|mediatek|micron|synopsys|cadence|wellfound)\b/.test(text);
  if (isIndiaPlatform || isGlobalPortal || /\blinkedin\b/.test(text)) tags.add('India');
  if (/\b(remote|online|virtual|global|wellfound|linkedin|devpost|mlh)\b/.test(text)) tags.add('Remote');
  if (isGlobalPortal || /\b(global|linkedin|wellfound)\b/.test(text)) tags.add('Global');
  if (!tags.size) tags.add('Global');
  return tags;
}

function inferStaticMode(item) {
  const text = getItemSearchText(item);
  if (/\b(hybrid)\b/.test(text)) return 'hybrid';
  if (/\b(online|virtual|remote|devpost|kaggle|hackerearth)\b/.test(text)) return 'online';
  if (/\b(in[- ]?person|sih|smart india hackathon|offline|campus)\b/.test(text)) return 'in-person';
  if (/\b(devfolio|mlh|unstop)\b/.test(text)) return 'hybrid';
  return 'online';
}

function getRelevanceRank(item) {
  if (typeof item.score === 'number') return item.score;
  const text = getItemSearchText(item);
  let score = 0;
  if (/\b(india|unstop|devfolio|sih|chipin|c2s|internshala|naukri|bengaluru|hyderabad|noida|pune|chennai)\b/.test(text)) score += 20;
  if (/\b(vlsi|rtl|verilog|systemverilog|asic|fpga|embedded|firmware|pcb|stm32|esp32)\b/.test(text)) score += 16;
  if (/\b(remote|online)\b/.test(text)) score += 6;
  return score;
}

function getDeadlineSortKey(item) {
  const d = item.deadline;
  if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return { bucket: 2, val: Infinity };
  const [y, m, day] = d.split('-').map(Number);
  const due = new Date(y, m - 1, day);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysLeft = Math.round((due - today) / 86400000);
  if (daysLeft >= 0) return { bucket: 0, val: daysLeft }; // soonest upcoming first
  return { bucket: 1, val: -daysLeft }; // recently overdue next
}

function getTimestampValue(item) {
  const candidates = [item.postedAt, item.date, item.fetchedAt];
  for (const c of candidates) {
    if (!c) continue;
    const ms = Date.parse(c);
    if (!Number.isNaN(ms)) return ms;
  }
  return 0;
}

function sortOpportunities(items, sortMode) {
  const copy = [...items];
  if (sortMode === 'deadline') {
    copy.sort((a, b) => {
      const ka = getDeadlineSortKey(a);
      const kb = getDeadlineSortKey(b);
      if (ka.bucket !== kb.bucket) return ka.bucket - kb.bucket;
      if (ka.val !== kb.val) return ka.val - kb.val;
      return getRelevanceRank(b) - getRelevanceRank(a);
    });
    return copy;
  }
  if (sortMode === 'newest') {
    copy.sort((a, b) => (getTimestampValue(b) - getTimestampValue(a)) || (getRelevanceRank(b) - getRelevanceRank(a)));
    return copy;
  }
  if (sortMode === 'alpha') {
    copy.sort((a, b) => String(a.title || a.name || '').localeCompare(String(b.title || b.name || ''), undefined, { sensitivity: 'base' }));
    return copy;
  }
  // Default: relevance
  copy.sort((a, b) => (getRelevanceRank(b) - getRelevanceRank(a)) || (getTimestampValue(b) - getTimestampValue(a)));
  return copy;
}

function hasActiveJobsFilter() {
  return Boolean(state.jobsQuery.trim()) || state.activeTrack !== 'All' || state.jobsRegion !== 'All';
}

function hasActiveHackFilter() {
  return Boolean(state.hackQuery.trim()) || state.activeHackCat !== 'All' || state.hackMode !== 'All' || state.hackStatus !== 'All';
}

function updateJobsSummaryAndEmpty() {
  const liveCount = document.querySelectorAll('#liveInternshipsList .live-card').length;
  const platCount = document.querySelectorAll('#platformFeedsList .feed-card').length;
  const portalCount = document.querySelectorAll('#portalsList .list-item').length;
  const total = liveCount + platCount + portalCount;
  const countEl = document.getElementById('jobsResultCount');
  if (countEl) countEl.textContent = `${total} shown`;
  const emptyEl = document.getElementById('jobsEmptyState');
  if (emptyEl) emptyEl.classList.toggle('hidden', total > 0);
}

function updateHackSummaryAndEmpty() {
  const liveCount = document.querySelectorAll('#liveHackathonsList .live-card').length;
  const platCount = document.querySelectorAll('#hackathonFeedsList .feed-card').length;
  const flagCount = document.querySelectorAll('#flagshipHackathonsList .list-item').length;
  const total = liveCount + platCount + flagCount;
  const countEl = document.getElementById('hackResultCount');
  if (countEl) countEl.textContent = `${total} shown`;
  const emptyEl = document.getElementById('hackEmptyState');
  if (emptyEl) emptyEl.classList.toggle('hidden', total > 0);
}

function renderJobsView() {
  renderLiveInternships();
  renderFeeds();
  updateJobsSummaryAndEmpty();
}

function renderHackathonsView() {
  renderLiveHackathons();
  renderHackathons();
  updateHackSummaryAndEmpty();
}

function resetJobsFilters() {
  haptic(8);
  state.jobsQuery = '';
  state.activeTrack = 'All';
  state.jobsRegion = 'All';
  state.jobsSort = 'relevance';
  const input = document.getElementById('jobsSearchInput');
  const clearBtn = document.getElementById('jobsSearchClear');
  const sortEl = document.getElementById('jobsSortSelect');
  if (input) input.value = '';
  if (clearBtn) clearBtn.classList.add('hidden');
  if (sortEl) sortEl.value = 'relevance';
  document.querySelectorAll('#trackChips .chip').forEach((c) => c.classList.toggle('active', c.dataset.track === 'All'));
  document.querySelectorAll('#jobRegionChips .chip').forEach((c) => c.classList.toggle('active', c.dataset.jobRegion === 'All'));
  renderJobsView();
  showToast('Internship filters reset');
}

function resetHackFilters() {
  haptic(8);
  state.hackQuery = '';
  state.activeHackCat = 'All';
  state.hackMode = 'All';
  state.hackStatus = 'All';
  state.hackSort = 'relevance';
  const input = document.getElementById('hackSearchInput');
  const clearBtn = document.getElementById('hackSearchClear');
  const sortEl = document.getElementById('hackSortSelect');
  if (input) input.value = '';
  if (clearBtn) clearBtn.classList.add('hidden');
  if (sortEl) sortEl.value = 'relevance';
  document.querySelectorAll('#hackChips .chip').forEach((c) => c.classList.toggle('active', c.dataset.hackCat === 'All'));
  document.querySelectorAll('#hackModeChips .chip').forEach((c) => c.classList.toggle('active', c.dataset.hackMode === 'All'));
  document.querySelectorAll('#hackStatusChips .chip').forEach((c) => c.classList.toggle('active', c.dataset.hackStatus === 'All'));
  renderHackathonsView();
  showToast('Hackathon filters reset');
}

// ---------------- Internships Feeds ----------------
function renderFeeds() {
  const list = document.getElementById('platformFeedsList');
  let filtered = (state.feeds.platforms || []).filter((p) => {
    const matchDomain = state.activeTrack === 'All' || p.track === state.activeTrack;
    const matchRegion = state.jobsRegion === 'All' || inferStaticRegionTags(p).has(state.jobsRegion);
    const matchQuery = matchesSearch(p, state.jobsQuery);
    return matchDomain && matchRegion && matchQuery;
  });
  filtered = sortOpportunities(filtered, state.jobsSort);

  list.innerHTML = filtered.length
    ? filtered.map((p) => {
      const href = state.activeWindow === 'day' ? p.urlDay : p.urlWeek;
      return `
        <a class="card feed-card" href="${escapeHTML(safeUrl(href) || '#')}" target="_blank" rel="noopener noreferrer">
          <div class="feed-top">
            <span class="feed-badge">${escapeHTML(p.badge)}</span>
            <span class="feed-track">${escapeHTML(p.track)} · ${state.activeWindow === 'day' ? '24h' : '7d'} ↗</span>
          </div>
          <h3>${escapeHTML(p.name)}</h3>
          <p class="muted small">${escapeHTML(p.subtitle)}</p>
        </a>
      `;
    }).join('')
    : '<div class="card"><p class="muted small empty-msg">No job platforms match these filters.</p></div>';

  const portals = document.getElementById('portalsList');
  let filteredPortals = (state.feeds.portals || []).filter((c) => {
    const matchRegion = state.jobsRegion === 'All' || inferStaticRegionTags(c).has(state.jobsRegion);
    const matchDomain = state.activeTrack === 'All' || matchesSearch(c, state.activeTrack.split(' ')[0]);
    const matchQuery = matchesSearch(c, state.jobsQuery);
    return matchRegion && matchDomain && matchQuery;
  });
  filteredPortals = sortOpportunities(filteredPortals, state.jobsSort);

  portals.innerHTML = filteredPortals.length
    ? filteredPortals.map((c) => `
      <a class="list-item" href="${escapeHTML(safeUrl(c.url) || '#')}" target="_blank" rel="noopener noreferrer">
        <div class="list-item-main">
          <strong>${escapeHTML(c.name)}</strong>
          <span>${escapeHTML(c.focus)}</span>
        </div>
        <span class="chevron">↗</span>
      </a>
    `).join('')
    : '<p class="muted small empty-msg">No career portals match these filters.</p>';
}

// ---------------- Classification Helpers (Hackathons vs Events) ----------------
function isHackathonItem(item) {
  if (!item) return false;
  const cat = String(item.category || '').toLowerCase();
  const platform = String(item.platform || '').toLowerCase();
  const title = String(item.title || '').toLowerCase();
  const blob = `${title} ${String(item.summary || '').toLowerCase()} ${String(item.url || '').toLowerCase()}`;

  // Respect normalized category from fetch-opportunities.js directly
  if (cat === 'hackathon' || cat === 'hackathons') return true;
  if (cat === 'workshop' || cat === 'internship') return false;

  // Dedicated hackathon platforms (fallback for legacy JSON)
  if (['devpost', 'devfolio', 'mlh', 'hackerearth', 'kaggle'].includes(platform)) return true;

  // Explicit pure workshop/webinar/conference/symposium without hackathon terms
  const isPureLearning = /\b(workshop|webinar|bootcamp|tutorial|seminar|symposium|conference|summit|expo)\b/.test(title);
  const hasHackKeyword = /\b(hackathon|hack|chipathon|buildathon|designathon|ideathon|contest|competition|challenge|tapeout|ctf)\b/.test(blob);
  if (hasHackKeyword && !isPureLearning) return true;
  if (/\b(hackathon|chipathon|buildathon|designathon|ideathon)\b/.test(title)) return true;
  return false;
}

function matchHackCategory(item, filter) {
  if (filter === 'All') return true;
  const blob = getItemSearchText(item);
  if (filter === 'Hardware / VLSI' || filter === 'VLSI' || filter === 'Hardware') {
    return /\b(vlsi|rtl|verilog|systemverilog|asic|soc|chip|silicon|tapeout|eda|semiconductor|fpga|pcb|analog|hardware|circuit|vivado|zynq|risc[- ]?v)\b/.test(blob);
  }
  if (filter === 'Embedded / IoT' || filter === 'Embedded') {
    return /\b(embedded|firmware|iot|mcu|stm32|esp32|arduino|rtos|robotics|sensor|edge|microcontroller)\b/.test(blob);
  }
  if (filter === 'AI + Hardware') {
    return /\b(ai|ml|machine learning|tinyml|edge ai|neural|smart|vision|llm|deep learning|kaggle|medtech|robotics|sensor|edge)\b/.test(blob);
  }
  if (filter === 'Open Innovation' || filter === 'Open') {
    const cat = String(item.category || '').toLowerCase();
    const plat = String(item.platform || item.badge || '').toLowerCase();
    return cat === 'open' || cat === 'hackathon' || cat === 'hackathons' || ['devfolio', 'devpost', 'mlh', 'hackerearth'].includes(plat) || /\b(open|innovation|national|sih|buildfest|general)\b/.test(blob);
  }
  return true;
}

function matchHackMode(item, mode, isLive = true) {
  if (mode === 'All') return true;
  if (isLive) {
    const m = String(item.mode || '').toLowerCase();
    if (m) return m === mode;
    const loc = `${item.location || ''} ${item.summary || ''}`.toLowerCase();
    if (mode === 'hybrid') return /hybrid/.test(loc);
    if (mode === 'online') return /online|virtual|remote/.test(loc);
    return !/online|virtual|remote|hybrid/.test(loc);
  }
  const inferred = inferStaticMode(item);
  if (mode === 'in-person') return inferred === 'in-person' || inferred === 'hybrid' || /\b(india|sih|unstop|devfolio)\b/.test(getItemSearchText(item));
  if (mode === 'hybrid') return inferred === 'hybrid' || /\b(hybrid|unstop|devfolio|mlh)\b/.test(getItemSearchText(item));
  return inferred === mode || /\b(online|virtual|devpost|devfolio|mlh|hackerearth|kaggle)\b/.test(getItemSearchText(item));
}

function matchHackStatus(item, status) {
  if (status === 'All') return true;
  const d = item.deadline;
  if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) {
    return status === 'open';
  }
  const [y, m, day] = d.split('-').map(Number);
  const due = new Date(y, m - 1, day);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysLeft = Math.round((due - today) / 86400000);
  if (status === 'closing') return daysLeft >= 0 && daysLeft <= 14;
  return daysLeft >= 0;
}

function matchEventCategory(item, filter) {
  if (filter === 'All') return true;
  const cat = String(item.category || '').toLowerCase();
  const blob = `${item.title || ''} ${item.summary || ''} ${item.focus || ''} ${item.subtitle || ''} ${item.type || ''}`.toLowerCase();
  if (cat === filter.toLowerCase()) return true;
  if (filter === 'VLSI') return /\b(vlsi|rtl|verilog|systemverilog|asic|soc|chip|silicon|tapeout|eda|semiconductor|risc[- ]?v)\b/.test(blob);
  if (filter === 'Embedded') return /\b(embedded|firmware|iot|mcu|stm32|esp32|arduino|rtos|pcb|microcontroller|fpga)\b/.test(blob);
  if (filter === 'Workshops') return cat === 'workshop' || /\b(workshop|bootcamp|training|tutorial|hands[- ]?on|lab)\b/.test(blob);
  if (filter === 'Conferences') return /\b(conference|symposium|summit|vlsid|dac|iccad|expo|colloquium)\b/.test(blob);
  if (filter === 'Webinars') return /\b(webinar|seminar|talk|session|webcast|meetup)\b/.test(blob);
  return false;
}

// ---------------- Dedicated Hackathons Tab ----------------
function renderHackathons() {
  const list = document.getElementById('hackathonFeedsList');
  if (list) {
    const feeds = state.feeds.hackathonFeeds || [];
    let filtered = feeds.filter((h) => (
      matchHackCategory(h, state.activeHackCat) &&
      matchHackMode(h, state.hackMode, false) &&
      matchesSearch(h, state.hackQuery)
    ));
    filtered = sortOpportunities(filtered, state.hackSort);
    list.innerHTML = filtered.length
      ? filtered.map((h) => `
        <a class="card feed-card" href="${escapeHTML(safeUrl(h.url) || '#')}" target="_blank" rel="noopener noreferrer">
          <div class="feed-top">
            <span class="feed-badge">${escapeHTML(h.badge)}</span>
            <span class="feed-track">${escapeHTML(h.category)} · ${escapeHTML(h.type)} ↗</span>
          </div>
          <h3>${escapeHTML(h.name)}</h3>
          <p class="muted small">${escapeHTML(h.subtitle)}</p>
        </a>
      `).join('')
      : '<div class="card"><p class="muted small empty-msg">No hackathon platforms match these filters.</p></div>';
  }

  const flagship = document.getElementById('flagshipHackathonsList');
  if (flagship) {
    let items = (state.feeds.flagshipHackathons || []).filter((f) => (
      matchHackCategory(f, state.activeHackCat) &&
      matchHackMode(f, state.hackMode, false) &&
      matchesSearch(f, state.hackQuery)
    ));
    items = sortOpportunities(items, state.hackSort);
    flagship.innerHTML = items.length
      ? items.map((f) => `
        <a class="list-item" href="${escapeHTML(safeUrl(f.url) || '#')}" target="_blank" rel="noopener noreferrer">
          <div class="list-item-main">
            <strong>${escapeHTML(f.name)}</strong>
            <span>${escapeHTML(f.focus)}</span>
          </div>
          <span class="chevron">↗</span>
        </a>
      `).join('')
      : '<p class="muted small empty-msg">No flagship hackathons match these filters.</p>';
  }
}

// ---------------- Refocused Events, Workshops & Conferences Tab ----------------
function renderEvents() {
  const list = document.getElementById('eventFeedsList');
  if (list) {
    const eventFeeds = state.feeds.eventFeeds || [];
    const filtered = eventFeeds.filter((e) => matchEventCategory(e, state.activeEventCat));
    list.innerHTML = filtered.length
      ? filtered.map((e) => `
        <a class="card feed-card" href="${escapeHTML(safeUrl(e.url) || '#')}" target="_blank" rel="noopener noreferrer">
          <div class="feed-top">
            <span class="feed-badge">${escapeHTML(e.badge)}</span>
            <span class="feed-track">${escapeHTML(e.category)} · ${escapeHTML(e.type)} ↗</span>
          </div>
          <h3>${escapeHTML(e.name)}</h3>
          <p class="muted small">${escapeHTML(e.subtitle)}</p>
        </a>
      `).join('')
      : '<div class="card"><p class="muted small empty-msg">No event platforms in this filter — tap All to view every platform.</p></div>';
  }

  const flagship = document.getElementById('flagshipEventsList');
  if (flagship) {
    const flagshipItems = (state.feeds.flagshipEvents || []).filter((f) => matchEventCategory(f, state.activeEventCat));
    flagship.innerHTML = flagshipItems.length
      ? flagshipItems.map((f) => `
        <a class="list-item" href="${escapeHTML(safeUrl(f.url) || '#')}" target="_blank" rel="noopener noreferrer">
          <div class="list-item-main">
            <strong>${escapeHTML(f.name)}</strong>
            <span>${escapeHTML(f.focus)}</span>
          </div>
          <span class="chevron">↗</span>
        </a>
      `).join('')
      : '<p class="muted small empty-msg">No flagship conferences in this filter — tap All to view every program.</p>';
  }
}

// ---------------- Verified Live Opportunities (GitHub Actions JSON) ----------------
function formatRelativeUpdate(iso) {
  if (!iso) return 'Awaiting first 12h sync';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Updated';
  const mins = Math.max(0, Math.floor((Date.now() - d.getTime()) / 60000));
  if (mins < 60) return `Verified ${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 48) return `Verified ${hrs}h ago`;
  return `Verified ${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`;
}

function normalizeTrackUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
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
    return String(raw || '').trim().toLowerCase().replace(/\/+$/, '');
  }
}

function isUrlTracked(url) {
  const norm = normalizeTrackUrl(url);
  if (!norm) return false;
  return state.roles.some((r) => normalizeTrackUrl(r.url) === norm);
}

function renderDueSoonBanner() {
  const card = document.getElementById('dueSoonCard');
  const pill = document.getElementById('dueSoonPill');
  const title = document.getElementById('dueSoonTitle');
  const sub = document.getElementById('dueSoonSub');
  if (!card || !pill || !title || !sub) return;

  const soon = state.roles
    .filter((r) => r.status !== 'Offer')
    .map((r) => ({ role: r, info: getDeadlineInfo(r.deadline) }))
    .filter((x) => x.info && x.info.daysLeft >= 0 && x.info.daysLeft <= 7)
    .sort((a, b) => a.info.daysLeft - b.info.daysLeft);

  if (!soon.length) {
    card.classList.add('hidden');
    return;
  }
  const top = soon[0];
  card.classList.remove('hidden');
  pill.className = `urgency-pill ${top.info.cls}`;
  pill.textContent = soon.length === 1 ? top.info.label : `${soon.length} due within 7d`;
  title.textContent = `${top.role.title} @ ${top.role.company}`;
  sub.textContent = `Next deadline: ${top.role.deadline} (${top.info.label}) · Tap to view Tracker`;
}

function syncTrackedBadgesAndDueSoon() {
  renderDueSoonBanner();
  if (state.live && (state.live.internships?.length || state.live.events?.length)) {
    renderLiveInternships();
    renderLiveHackathons();
    renderLiveEvents();
  }
}

function buildLiveCardHTML(item, idx, kind) {
  const modeLabel = item.mode
    ? item.mode.replace(/\b\w/g, (c) => c.toUpperCase())
    : '';
  const dueInfo = getDeadlineInfo(item.deadline);
  const metaParts = [item.org, item.location, modeLabel, dueInfo ? '' : (item.date || item.deadline)].filter(Boolean);
  const region = item.region || 'Global';
  const regionCls = region.toLowerCase();
  const catLabel = item.category
    ? item.category.charAt(0).toUpperCase() + item.category.slice(1)
    : '';
  const trackLabel = kind === 'internship' ? (item.track || catLabel) : catLabel;
  const tracked = isUrlTracked(item.url);
  return `
    <div class="card live-card">
      <div class="feed-top">
        <span class="live-badges">
          <span class="verified-badge">Verified Live</span>
          <span class="region-badge ${escapeHTML(regionCls)}">${escapeHTML(region)}</span>
          ${dueInfo ? `<span class="urgency-pill ${dueInfo.cls}">${escapeHTML(dueInfo.label)}</span>` : ''}
        </span>
        <span class="feed-track">${escapeHTML(trackLabel)} · ${escapeHTML(item.platform)}</span>
      </div>
      <h3>${escapeHTML(item.title)}</h3>
      <div class="live-card-meta">${metaParts.map((m) => `<span>${escapeHTML(m)}</span>`).join('')}${dueInfo && item.deadline ? `<span>Due: ${escapeHTML(item.deadline)}</span>` : ''}</div>
      ${item.summary ? `<p class="muted small">${escapeHTML(item.summary)}</p>` : ''}
      <div class="live-card-actions">
        ${safeUrl(item.url) ? `<a class="text-btn" href="${escapeHTML(safeUrl(item.url))}" target="_blank" rel="noopener noreferrer">Open Posting ↗</a>` : ''}
        ${tracked
          ? `<button class="btn subtle small tracked-btn" data-open-tracked="1">✓ Tracked</button>`
          : `<button class="btn subtle small" data-track-live="${kind}:${idx}">+ Track</button>`}
      </div>
    </div>
  `;
}

function bindLiveTrackButtons(container, items, kind) {
  container.querySelectorAll('[data-open-tracked]').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic(8);
      switchTab('tab-tracker');
    });
  });
  container.querySelectorAll('[data-track-live]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.trackLive.split(':')[1]);
      const item = items[idx];
      if (!item) return;
      haptic(8);
      openModal({
        id: '',
        title: item.title,
        company: item.org || item.platform,
        platform: item.platform === 'GitHub Repo' ? 'Career Portal' : item.platform,
        track: kind === 'internship'
          ? (item.track || 'VLSI / RTL')
          : kind === 'hackathon'
            ? 'Hackathon'
            : (isHackathonItem(item) ? 'Hackathon' : 'Workshop'),
        status: 'Saved',
        deadline: /^\d{4}-\d{2}-\d{2}$/.test(item.deadline || '') ? item.deadline : '',
        url: item.url,
        notes: item.summary || ''
      });
    });
  });
}

function isNotExpiredLive(item) {
  const d = item && item.deadline;
  if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return true;
  return d >= localDateKey();
}

function renderLiveInternships() {
  const list = document.getElementById('liveInternshipsList');
  const pill = document.getElementById('liveJobsSyncPill');
  if (!list || !pill) return;

  const updatedLabel = formatRelativeUpdate(state.live.updatedAt);
  const all = (Array.isArray(state.live.internships) ? state.live.internships : []).filter(isNotExpiredLive);
  let filtered = all.filter((item) => {
    const matchDomain = state.activeTrack === 'All' || item.track === state.activeTrack;
    const matchRegion = state.jobsRegion === 'All' || (item.region || 'Global') === state.jobsRegion;
    const matchQuery = matchesSearch(item, state.jobsQuery);
    return matchDomain && matchRegion && matchQuery;
  });
  filtered = sortOpportunities(filtered, state.jobsSort);

  pill.textContent = all.length ? `${filtered.length} Live · ${updatedLabel}` : updatedLabel;
  pill.className = 'pill micro-pill ' + (all.length ? 'ok' : '');

  if (!filtered.length) {
    list.innerHTML = `<div class="card"><p class="muted small empty-msg">${
      all.length
        ? (hasActiveJobsFilter() ? 'No verified live internships match your search or filters.' : 'No verified live internships right now — check the platforms below.')
        : 'GitHub Actions refreshes verified HTTP-200 listings every 12 hours. Use the live portal feeds below anytime.'
    }</p></div>`;
    return;
  }

  list.innerHTML = filtered.map((item, idx) => buildLiveCardHTML(item, idx, 'internship')).join('');
  bindLiveTrackButtons(list, filtered, 'internship');
}

function renderLiveHackathons() {
  const list = document.getElementById('liveHackathonsList');
  const pill = document.getElementById('liveHackSyncPill');
  const badge = document.getElementById('hackCountBadge');
  if (!list || !pill) return;

  const updatedLabel = formatRelativeUpdate(state.live.updatedAt);
  const all = (Array.isArray(state.live.events) ? state.live.events : []).filter((item) => isHackathonItem(item) && isNotExpiredLive(item));
  let filtered = all.filter((item) => (
    matchHackCategory(item, state.activeHackCat) &&
    matchHackMode(item, state.hackMode, true) &&
    matchHackStatus(item, state.hackStatus) &&
    matchesSearch(item, state.hackQuery)
  ));
  filtered = sortOpportunities(filtered, state.hackSort);

  if (badge) {
    badge.textContent = all.length ? `${all.length} Active` : '0 Active';
    badge.className = 'pill micro-pill head-pill ' + (all.length ? 'ok' : '');
  }
  pill.textContent = all.length ? `${filtered.length} Live · ${updatedLabel}` : updatedLabel;
  pill.className = 'pill micro-pill ' + (all.length ? 'ok' : '');

  if (!filtered.length) {
    list.innerHTML = `<div class="card"><p class="muted small empty-msg">${
      all.length
        ? (hasActiveHackFilter() ? 'No verified live hackathons match your search or filters.' : 'No verified live hackathons right now — browse the platforms below.')
        : 'GitHub Actions refreshes verified HTTP-200 hackathons every 12 hours. Use the platforms below anytime.'
    }</p></div>`;
    return;
  }

  list.innerHTML = filtered.map((item, idx) => buildLiveCardHTML(item, idx, 'hackathon')).join('');
  bindLiveTrackButtons(list, filtered, 'hackathon');
}

function renderLiveEvents() {
  const list = document.getElementById('liveEventsList');
  const pill = document.getElementById('liveEventsSyncPill');
  if (!list || !pill) return;

  const updatedLabel = formatRelativeUpdate(state.live.updatedAt);
  const all = (Array.isArray(state.live.events) ? state.live.events : []).filter((item) => !isHackathonItem(item) && isNotExpiredLive(item));
  const filtered = all.filter((item) => matchEventCategory(item, state.activeEventCat));

  pill.textContent = all.length ? `${filtered.length} Live · ${updatedLabel}` : updatedLabel;
  pill.className = 'pill micro-pill ' + (all.length ? 'ok' : '');

  if (!filtered.length) {
    list.innerHTML = `<div class="card"><p class="muted small empty-msg">${
      all.length
        ? 'No verified live workshops or events match this filter — tap All or explore the platforms below.'
        : 'GitHub Actions refreshes verified HTTP-200 workshops & events every 12 hours. Use the platforms below anytime.'
    }</p></div>`;
    return;
  }

  list.innerHTML = filtered.map((item, idx) => buildLiveCardHTML(item, idx, 'event')).join('');
  bindLiveTrackButtons(list, filtered, 'event');
}

async function fetchLiveOpportunities() {
  try {
    const res = await fetch(`./data/live-opportunities.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.live = {
      updatedAt: data.updatedAt || null,
      internships: Array.isArray(data.internships) ? data.internships : [],
      events: Array.isArray(data.events) ? data.events : []
    };
  } catch {
    // Keep default empty state; static portal feeds remain available
  }
  renderLiveInternships();
  renderLiveHackathons();
  renderLiveEvents();
  updateJobsSummaryAndEmpty();
  updateHackSummaryAndEmpty();
}

// ---------------- Tracker Deadline Urgency & Single-Event .ics ----------------
function getDeadlineInfo(deadlineStr) {
  if (!deadlineStr || !/^\d{4}-\d{2}-\d{2}$/.test(deadlineStr)) return null;
  const [y, m, d] = deadlineStr.split('-').map(Number);
  const due = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysLeft = Math.round((due - today) / 86400000);

  if (daysLeft < 0) {
    return { daysLeft, label: 'Overdue', cls: 'overdue', sub: `${Math.abs(daysLeft)}d ago` };
  }
  if (daysLeft === 0) {
    return { daysLeft, label: 'Due Today', cls: 'urgent', sub: deadlineStr };
  }
  if (daysLeft <= 3) {
    return { daysLeft, label: `${daysLeft}d left`, cls: 'soon', sub: deadlineStr };
  }
  if (daysLeft <= 7) {
    return { daysLeft, label: `${daysLeft}d left`, cls: 'upcoming', sub: deadlineStr };
  }
  return { daysLeft, label: `${daysLeft}d left`, cls: 'calm', sub: deadlineStr };
}

function escapeIcsText(str = '') {
  return String(str)
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function downloadRoleCalendarAlert(role) {
  if (!role || !role.deadline || !/^\d{4}-\d{2}-\d{2}$/.test(role.deadline)) {
    showToast('Add a deadline first to set a Calendar Alert');
    return;
  }
  haptic(8);
  const [y, m, d] = role.deadline.split('-').map(Number);
  const alertDate = new Date(y, m - 1, d - 1, 9, 0, 0, 0); // 9:00 AM the day before
  const pad = (n) => String(n).padStart(2, '0');
  const dtStart = `${alertDate.getFullYear()}${pad(alertDate.getMonth() + 1)}${pad(alertDate.getDate())}T090000`;
  const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

  const descParts = [
    `Deadline: ${role.deadline}`,
    `Company: ${role.company || 'N/A'}`,
    `Platform: ${role.platform || 'N/A'}`,
    `Track: ${role.track || 'N/A'}`
  ];
  const safeRoleUrl = safeUrl(role.url);
  if (safeRoleUrl) descParts.push(`Apply here: ${safeRoleUrl}`);
  if (role.notes) descParts.push(`Notes: ${role.notes}`);

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Annuraj-Tech//SiliconPulse//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:siliconpulse-${role.id}-${Date.now()}@annuraj-tech`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${dtStart}`,
    'DURATION:PT30M',
    `SUMMARY:${escapeIcsText(`Deadline Tomorrow: ${role.title} @ ${role.company}`)}`,
    `DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`,
    ...(safeRoleUrl ? [`URL:${safeRoleUrl}`] : []),
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(`${role.title} deadline is tomorrow (${role.deadline})!`)}`,
    'TRIGGER:-PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n');

  const slug = String(role.company || role.title || 'role')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32) || 'role';

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `siliconpulse-alert-${slug}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(a.href);

  const label = alertDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const isPast = alertDate < new Date();
  showToast(isPast ? `Alert downloaded (9 AM ${label} has passed)` : `Calendar alert set for 9:00 AM on ${label}`);
}

// ---------------- Tracker CRUD ----------------
function renderTracker() {
  const counts = { Saved: 0, Applied: 0, Interview: 0, Offer: 0 };
  for (const r of state.roles) counts[r.status] = (counts[r.status] || 0) + 1;
  document.getElementById('statSaved').textContent = String(counts.Saved);
  document.getElementById('statApplied').textContent = String(counts.Applied);
  const intTotalEl = document.getElementById('statInterviewTotal');
  if (intTotalEl) intTotalEl.textContent = String(counts.Interview + counts.Offer);
  document.getElementById('statInterview').textContent = String(counts.Interview);
  const offerEl = document.getElementById('statOffer');
  if (offerEl) offerEl.textContent = String(counts.Offer);

  // Filter then sort: upcoming nearest deadlines (0, 1, 2...) first, then overdue, then no-deadline
  const visible = state.roles
    .filter((r) => state.activeStatus === 'All' || r.status === state.activeStatus)
    .map((r) => ({ role: r, info: getDeadlineInfo(r.deadline) }))
    .sort((a, b) => {
      const aHas = a.info !== null;
      const bHas = b.info !== null;
      if (aHas && !bHas) return -1;
      if (!aHas && bHas) return 1;
      if (!aHas && !bHas) return 0;
      const aOverdue = a.info.daysLeft < 0;
      const bOverdue = b.info.daysLeft < 0;
      if (!aOverdue && bOverdue) return -1;
      if (aOverdue && !bOverdue) return 1;
      if (!aOverdue && !bOverdue) return a.info.daysLeft - b.info.daysLeft;
      return b.info.daysLeft - a.info.daysLeft; // most recently overdue first
    });

  const el = document.getElementById('trackerList');
  renderDueSoonBanner();

  if (!visible.length) {
    el.innerHTML = `<div class="card"><p class="muted small empty-msg">No internships here yet. Tap <strong>+ Add</strong> to save a role from LinkedIn, Unstop, or a career portal.</p></div>`;
    return;
  }

  el.innerHTML = visible.map(({ role: r, info }) => `
    <div class="swipe-wrap" data-role-wrap="${escapeHTML(r.id)}">
      <div class="swipe-bg" aria-hidden="true">
        <span class="swipe-bg-left">✓ Next Status</span>
        <span class="swipe-bg-right">Delete ✕</span>
      </div>
      <div class="card tracker-card" data-role-card="${escapeHTML(r.id)}">
        <div class="tracker-top">
          <div>
            <div class="tracker-title">${escapeHTML(r.title)}</div>
            <div class="tracker-company">${escapeHTML(r.company)} · ${escapeHTML(r.platform)}</div>
          </div>
          <button class="status-btn ${escapeHTML(r.status)}" data-cycle="${escapeHTML(r.id)}" title="Tap or swipe right to advance">${escapeHTML(r.status)}</button>
        </div>
        <div class="tracker-meta">
          <span>${escapeHTML(r.track)}</span>
          ${info ? `<span class="urgency-pill ${info.cls}">${escapeHTML(info.label)}</span>` : ''}
          ${r.deadline ? `<span>Due: ${escapeHTML(r.deadline)}</span>` : ''}
        </div>
        ${r.notes ? `<p class="tracker-notes">${escapeHTML(r.notes)}</p>` : ''}
        <div class="tracker-actions">
          ${safeUrl(r.url) ? `<a class="text-btn" href="${escapeHTML(safeUrl(r.url))}" target="_blank" rel="noopener noreferrer">Open ↗</a>` : ''}
          ${info ? `<button class="text-btn" data-cal-alert="${escapeHTML(r.id)}">Calendar Alert</button>` : ''}
          <button class="text-btn desk-quick-advance" data-cycle="${escapeHTML(r.id)}" title="Advance status">Next →</button>
          <button class="text-btn" data-edit="${escapeHTML(r.id)}">Edit</button>
          <button class="text-btn danger" data-del="${escapeHTML(r.id)}">Delete</button>
        </div>
      </div>
    </div>
  `).join('');

  el.querySelectorAll('[data-cycle]').forEach((btn) => {
    btn.addEventListener('click', () => cycleRoleStatus(btn.dataset.cycle));
  });

  el.querySelectorAll('[data-cal-alert]').forEach((btn) => {
    btn.addEventListener('click', () => downloadRoleCalendarAlert(state.roles.find((x) => x.id === btn.dataset.calAlert)));
  });

  el.querySelectorAll('[data-edit]').forEach((btn) => {
    btn.addEventListener('click', () => openModal(state.roles.find((x) => x.id === btn.dataset.edit)));
  });

  el.querySelectorAll('[data-del]').forEach((btn) => {
    btn.addEventListener('click', () => removeRoleWithMotion(btn.dataset.del));
  });

  bindTrackerSwipeGestures(el);
}

function cycleRoleStatus(roleId) {
  const role = state.roles.find((x) => x.id === roleId);
  if (!role) return;
  haptic(8);
  role.status = STATUS_CYCLE[(STATUS_CYCLE.indexOf(role.status) + 1) % STATUS_CYCLE.length];
  saveRoles();
  renderTracker();
  showToast(`Status → ${role.status}`);
}

function removeRoleWithMotion(roleId) {
  const idx = state.roles.findIndex((x) => x.id === roleId);
  if (idx === -1) return;
  const removed = state.roles[idx];
  haptic(8);

  const commitRemove = () => {
    state.roles = state.roles.filter((x) => x.id !== roleId);
    saveRoles();
    renderTracker();
    syncTrackedBadgesAndDueSoon();
    showToast('Role deleted', {
      duration: 4000,
      actionLabel: 'Undo Delete',
      onAction: () => {
        if (state.roles.some((x) => x.id === removed.id)) return;
        const insertAt = Math.min(idx, state.roles.length);
        state.roles.splice(insertAt, 0, removed);
        saveRoles();
        renderTracker();
        syncTrackedBadgesAndDueSoon();
        haptic(8);
        showToast('Role restored');
      }
    });
  };

  const wrap = document.querySelector(`[data-role-wrap="${CSS.escape(roleId)}"]`);
  if (wrap) {
    wrap.style.maxHeight = `${wrap.offsetHeight}px`;
    requestAnimationFrame(() => wrap.classList.add('removing'));
    setTimeout(commitRemove, 260);
  } else {
    commitRemove();
  }
}

// ---------------- Horizontal Swipe Gestures (Tracker Cards) ----------------
function bindTrackerSwipeGestures(container) {
  const STATUS_THRESHOLD = 84;
  const DELETE_THRESHOLD = 90;
  const DIRECTION_RATIO = 2.5;
  const LOCK_MIN_PX = 10;

  container.querySelectorAll('.swipe-wrap').forEach((wrap) => {
    const roleId = wrap.dataset.roleWrap;
    const card = wrap.querySelector('.tracker-card');
    if (!card) return;

    let startX = 0, startY = 0, dx = 0, active = false, lockedHorizontal = false, crossed = false;

    card.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1 || e.target.closest('button, a')) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      dx = 0;
      active = true;
      lockedHorizontal = false;
      crossed = false;
    }, { passive: true });

    card.addEventListener('touchmove', (e) => {
      if (!active) return;
      const curX = e.touches[0].clientX;
      const curY = e.touches[0].clientY;
      const moveX = curX - startX;
      const moveY = curY - startY;
      const absX = Math.abs(moveX);
      const absY = Math.abs(moveY);

      if (!lockedHorizontal) {
        if (absY > LOCK_MIN_PX && absX < absY * DIRECTION_RATIO) {
          active = false;
          return;
        }
        if (absX > LOCK_MIN_PX && absX >= absY * DIRECTION_RATIO) {
          lockedHorizontal = true;
          card.classList.add('dragging');
        } else {
          return;
        }
      }

      dx = Math.max(-140, Math.min(140, moveX));
      card.style.transform = `translate3d(${dx}px, 0, 0)`;
      wrap.classList.toggle('show-right', dx > 20);
      wrap.classList.toggle('show-left', dx < -20);

      const hitThreshold = dx >= STATUS_THRESHOLD || dx <= -DELETE_THRESHOLD;
      if (hitThreshold && !crossed) {
        crossed = true;
        haptic(8);
      } else if (!hitThreshold && crossed) {
        crossed = false;
      }
    }, { passive: true });

    const finishSwipe = () => {
      if (!active && !lockedHorizontal) return;
      card.classList.remove('dragging');
      if (dx >= STATUS_THRESHOLD) {
        card.style.transform = 'translate3d(0, 0, 0)';
        wrap.classList.remove('show-right', 'show-left');
        cycleRoleStatus(roleId);
      } else if (dx <= -DELETE_THRESHOLD) {
        card.style.transform = 'translate3d(-110%, 0, 0)';
        removeRoleWithMotion(roleId);
      } else {
        card.style.transform = 'translate3d(0, 0, 0)';
        wrap.classList.remove('show-right', 'show-left');
      }
      active = false;
      lockedHorizontal = false;
      dx = 0;
    };

    card.addEventListener('touchend', finishSwipe, { passive: true });
    card.addEventListener('touchcancel', finishSwipe, { passive: true });
  });
}

// ---------------- Pull-Down Manual GitHub Sync ----------------
function initPullToSync() {
  const indicator = document.getElementById('ptrIndicator');
  const textEl = document.getElementById('ptrText');
  if (!indicator || !textEl) return;

  const THRESHOLD = 66;
  let startY = 0, pulling = false, dist = 0, readyFired = false, syncing = false;

  document.addEventListener('touchstart', (e) => {
    if (syncing || window.scrollY > 0 || e.touches.length !== 1) return;
    if (document.getElementById('roleModal').classList.contains('open')) return;
    if (!document.getElementById('tab-today').classList.contains('active')) return;
    startY = e.touches[0].clientY;
    pulling = true;
    dist = 0;
    readyFired = false;
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (!pulling || syncing) return;
    const raw = e.touches[0].clientY - startY;
    if (raw <= 0 || window.scrollY > 0) {
      indicator.classList.remove('visible', 'ready', 'dragging');
      indicator.style.transform = '';
      pulling = false;
      return;
    }
    dist = Math.min(104, raw * 0.52);
    indicator.classList.add('visible', 'dragging');
    indicator.style.transform = `translate3d(-50%, ${dist - 36}px, 0) scale(${Math.min(1, 0.88 + dist / 400)})`;

    if (dist >= THRESHOLD) {
      indicator.classList.add('ready');
      textEl.textContent = 'Release to sync';
      if (!readyFired) {
        readyFired = true;
        haptic(8);
      }
    } else {
      indicator.classList.remove('ready');
      textEl.textContent = 'Pull to sync';
      readyFired = false;
    }
  }, { passive: true });

  const endPull = async () => {
    if (!pulling || syncing) return;
    pulling = false;
    indicator.classList.remove('dragging');
    if (dist >= THRESHOLD) {
      syncing = true;
      haptic(8);
      indicator.classList.remove('ready');
      indicator.classList.add('syncing', 'visible');
      indicator.style.transform = 'translate3d(-50%, 10px, 0) scale(1)';
      textEl.textContent = 'Syncing GitHub...';
      await fetchGitHub(true);
      setTimeout(() => {
        indicator.classList.remove('visible', 'syncing');
        indicator.style.transform = '';
        textEl.textContent = 'Pull to sync';
        syncing = false;
      }, 360);
    } else {
      indicator.classList.remove('visible', 'ready');
      indicator.style.transform = '';
    }
    dist = 0;
  };

  document.addEventListener('touchend', endPull, { passive: true });
  document.addEventListener('touchcancel', endPull, { passive: true });
}

function openModal(role = null) {
  document.getElementById('modalTitle').textContent = role ? 'Edit Internship' : 'Save Internship';
  document.getElementById('roleId').value = role?.id || '';
  document.getElementById('roleTitle').value = role?.title || '';
  document.getElementById('roleCompany').value = role?.company || '';
  document.getElementById('rolePlatform').value = role?.platform || 'LinkedIn';
  document.getElementById('roleTrack').value = role?.track || 'VLSI / RTL';
  document.getElementById('roleStatus').value = role?.status || 'Saved';
  document.getElementById('roleDeadline').value = role?.deadline || '';
  document.getElementById('roleUrl').value = role?.url || '';
  document.getElementById('roleNotes').value = role?.notes || '';
  const modal = document.getElementById('roleModal');
  modal.classList.remove('hidden');
  requestAnimationFrame(() => modal.classList.add('open'));
}

function closeModal() {
  const modal = document.getElementById('roleModal');
  modal.classList.remove('open');
  setTimeout(() => modal.classList.add('hidden'), 320);
}

// ---------------- Daily Calendar Alarm (.ics) ----------------
function formatIcsDateLocal(timeStr) {
  const [hh, mm] = timeStr.split(':').map(Number);
  const d = new Date();
  d.setHours(hh, mm, 0, 0);
  if (d <= new Date()) d.setDate(d.getDate() + 1);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
}

function downloadDailyAlarms() {
  const appUrl = location.href.split('#')[0];
  const jobStart = formatIcsDateLocal(state.prefs.jobTime);
  const pushStart = formatIcsDateLocal(state.prefs.pushTime);
  const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Annuraj-Tech//SiliconPulse//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:siliconpulse-jobs-${Date.now()}@annuraj-tech`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${jobStart}`,
    'DURATION:PT15M',
    'RRULE:FREQ=DAILY',
    'SUMMARY:Check VLSI & Embedded Internships',
    `DESCRIPTION:Open SiliconPulse to check LinkedIn, Unstop & chipmaker portals: ${appUrl}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Check fresh VLSI & Embedded internships!',
    'TRIGGER:-PT0M',
    'END:VALARM',
    'END:VEVENT',
    'BEGIN:VEVENT',
    `UID:siliconpulse-push-${Date.now()}@annuraj-tech`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${pushStart}`,
    'DURATION:PT30M',
    'RRULE:FREQ=DAILY',
    'SUMMARY:Daily GitHub Push Reminder',
    `DESCRIPTION:Keep your streak alive on GitHub (@${state.prefs.username})! Open SiliconPulse: ${appUrl}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Time to push today\'s progress to GitHub!',
    'TRIGGER:-PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'siliconpulse-daily-reminders.ics';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(a.href);
  showToast('Calendar alarms downloaded — tap to import!');
}

// ---------------- In-App Web Notification ----------------
async function enableWebAlerts() {
  if (!('Notification' in window)) {
    showToast('Use the .ics alarm on this browser');
    return;
  }
  const perm = await Notification.requestPermission();
  state.prefs.alertsEnabled = perm === 'granted';
  savePrefs();
  if (perm === 'granted') {
    new Notification('SiliconPulse active', {
      body: `Reminders set for ${state.prefs.jobTime} (internships) & ${state.prefs.pushTime} (GitHub).`,
      icon: './icons/icon-192.png'
    });
    showToast('Web alerts enabled');
  } else {
    showToast('Alerts blocked — use .ics Calendar alarms');
  }
}

function checkDueInAppNotification() {
  if (!state.prefs.alertsEnabled || !('Notification' in window) || Notification.permission !== 'granted') return;
  const now = new Date();
  const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const key = `${localDateKey()}-${hm}`;
  if (key === state.lastNotifiedKey) return;
  if (hm === state.prefs.jobTime) {
    state.lastNotifiedKey = key;
    new Notification('VLSI & Embedded Internship Check', { body: 'Tap to browse fresh LinkedIn, Unstop & official openings.', icon: './icons/icon-192.png' });
  } else if (hm === state.prefs.pushTime) {
    state.lastNotifiedKey = key;
    new Notification('Daily GitHub Push Reminder', { body: `Keep your @${state.prefs.username} streak alive before midnight!`, icon: './icons/icon-192.png' });
  }
}

// ---------------- Android Web Share Target ----------------
function detectTrackFromText(text) {
  const s = String(text || '').toLowerCase();
  if (/\b(workshop|webinar|bootcamp|tutorial|seminar|training)\b/.test(s)) return 'Workshop';
  if (/\b(hackathon|hack|chipathon|contest|competition|challenge)\b/.test(s)) return 'Hackathon';
  if (/\b(fpga|vivado|zynq|hls)\b/.test(s)) return 'FPGA';
  if (/\b(pcb|analog|mixed[- ]?signal|spice|kicad|orcad)\b/.test(s)) return 'Analog / PCB';
  if (/\b(embedded|firmware|stm32|esp32|arduino|rtos|microcontroller|mcu|iot|robotics)\b/.test(s)) return 'Embedded';
  if (/\b(vlsi|rtl|verilog|systemverilog|vhdl|asic|soc|semiconductor|silicon|tapeout|eda|risc[- ]?v|verification)\b/.test(s)) return 'VLSI / RTL';
  return 'Other';
}

function detectPlatformFromUrl(urlStr) {
  try {
    const h = new URL(urlStr).hostname.toLowerCase();
    if (h.includes('linkedin.com')) return 'LinkedIn';
    if (h.includes('unstop.com')) return 'Unstop';
    if (h.includes('devpost.com')) return 'Devpost';
    if (h.includes('devfolio.co')) return 'Devfolio';
    if (h.includes('mlh.io')) return 'MLH';
    if (h.includes('internshala.com')) return 'Internshala';
    if (h.includes('naukri.com')) return 'Naukri';
    if (h.includes('eventbrite.') || h.includes('lu.ma')) return 'Eventbrite / Luma';
    return 'Career Portal';
  } catch {
    return 'Other';
  }
}

function handleIncomingShareTarget() {
  const params = new URLSearchParams(window.location.search);
  const rawTitle = (params.get('title') || '').trim();
  const rawText = (params.get('text') || '').trim();
  const rawUrl = (params.get('url') || '').trim();

  if (!rawTitle && !rawText && !rawUrl) return;

  // Android apps frequently embed the URL inside "text" rather than "url"
  const urlMatch = `${rawUrl} ${rawText}`.match(/https?:\/\/[^\s"'<>]+/i);
  const sharedUrl = rawUrl || (urlMatch ? urlMatch[0] : '');

  // Clean residual URL out of title/notes
  const cleanedText = rawText.replace(/https?:\/\/[^\s"'<>]+/gi, '').replace(/\s+/g, ' ').trim();
  const sharedTitle = rawTitle || cleanedText.slice(0, 90);
  const combined = `${sharedTitle} ${cleanedText} ${sharedUrl}`;

  // Clean URL query string immediately so refresh doesn't re-open the modal
  window.history.replaceState(null, '', window.location.pathname + window.location.hash);

  switchTab('tab-tracker');
  haptic(8);
  openModal({
    id: '',
    title: sharedTitle,
    company: '',
    platform: detectPlatformFromUrl(sharedUrl),
    track: detectTrackFromText(combined),
    status: 'Saved',
    deadline: '',
    url: sharedUrl,
    notes: cleanedText && cleanedText !== sharedTitle ? cleanedText : ''
  });
  showToast('Shared link loaded into Tracker');
}

// ---------------- Quick Copy Links (Jobs Tab) ----------------
function refreshQuickCopyUI() {
  const ql = state.prefs.quickLinks || DEFAULT_PREFS.quickLinks;
  document.querySelectorAll('#quickCopyBar [data-copy-key]').forEach((btn) => {
    const val = (ql[btn.dataset.copyKey] || '').trim();
    btn.classList.toggle('is-empty', !val);
  });
  const map = {
    qcGithubInput: ql.github || '',
    qcLinkedinInput: ql.linkedin || '',
    qcResumeInput: ql.resume || '',
    qcEmailInput: ql.email || ''
  };
  for (const [id, val] of Object.entries(map)) {
    const el = document.getElementById(id);
    if (el) el.value = val;
  }
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

async function copyQuickLink(key, btnEl) {
  const label = QUICK_LINK_LABELS[key] || 'Link';
  const val = ((state.prefs.quickLinks && state.prefs.quickLinks[key]) || '').trim();
  haptic(8);
  if (!val) {
    showToast(`Set your ${label} in Settings first`);
    return;
  }
  const ok = await copyTextToClipboard(val);
  if (!ok) {
    showToast(`Could not copy ${label}`);
    return;
  }
  if (btnEl) {
    btnEl.classList.add('copied');
    clearTimeout(btnEl._copyTimer);
    btnEl._copyTimer = setTimeout(() => btnEl.classList.remove('copied'), 1200);
  }
  showToast(`Copied ${label}`);
}

// ---------------- Smart Paste from Clipboard (Tracker Modal) ----------------
function detectPlatformFromText(text) {
  const s = String(text || '').toLowerCase();
  if (s.includes('linkedin')) return 'LinkedIn';
  if (s.includes('unstop')) return 'Unstop';
  if (s.includes('devpost')) return 'Devpost';
  if (s.includes('devfolio')) return 'Devfolio';
  if (s.includes('mlh.io') || /\bmlh\b/.test(s)) return 'MLH';
  if (s.includes('internshala')) return 'Internshala';
  if (s.includes('naukri')) return 'Naukri';
  if (s.includes('eventbrite') || s.includes('lu.ma')) return 'Eventbrite / Luma';
  return '';
}

function parseSmartPaste(rawText) {
  const raw = String(rawText || '').trim();
  const urlMatch = raw.match(/https?:\/\/[^\s"'<>)\]]+/i);
  const url = urlMatch ? urlMatch[0].replace(/[.,;:!?]+$/, '') : '';

  const noisePrefix = /^(?:check out (?:this )?(?:job|internship|opportunity|role|event|hackathon|post) on [a-z\s]+:|i found this (?:job|internship|opportunity|role|post) on [a-z\s]+:|sharing this:|apply now:|view job:|hiring alert:?)\s*/i;
  const platformNoise = /^(?:linkedin|unstop|internshala|naukri|devpost|devfolio|mlh|eventbrite|apply now|jobs?|careers?|hiring)$/i;

  const notesNoise = /^(?:apply(?:\s+(?:here|now|on|at))?|register(?:\s+(?:here|now|on|at))?|link|url|details?|more info)[:\s-]*$/i;
  const lines = raw
    .replace(/https?:\/\/[^\s"'<>)\]]+/gi, ' ')
    .split(/\r?\n/)
    .map((line) => line.replace(noisePrefix, '').replace(/\s+/g, ' ').trim())
    .filter((line) => line.length >= 2 && !notesNoise.test(line));

  let title = '';
  let company = '';
  if (lines.length) {
    const first = lines[0];
    const hiringMatch = first.match(/^(.{2,60}?)\s+(?:is\s+)?hiring(?:\s+for)?\s+(.{2,90})$/i);
    const atMatch = first.match(/^(.{2,90}?)\s+(?:at|@)\s+(.{2,60})$/i);
    const sepMatch = first.match(/^(.{2,90}?)\s+[|\u2013\u2014\-]\s+(.{2,60})$/);

    if (hiringMatch) {
      company = hiringMatch[1].trim();
      title = hiringMatch[2].trim();
    } else if (atMatch && !platformNoise.test(atMatch[2].trim())) {
      title = atMatch[1].trim();
      company = atMatch[2].trim();
    } else if (sepMatch && !platformNoise.test(sepMatch[2].trim())) {
      title = sepMatch[1].trim();
      company = sepMatch[2].trim();
    } else {
      title = first;
    }
  }

  title = title.replace(/[.,;:]+$/, '').slice(0, 90);
  company = company.replace(/[.,;:]+$/, '').slice(0, 60);

  const notes = lines.length > 1 ? lines.slice(1).join(' · ').slice(0, 300) : '';
  const platform = url ? detectPlatformFromUrl(url) : (detectPlatformFromText(raw) || 'Other');
  const track = detectTrackFromText(`${title} ${company} ${lines.join(' ')} ${url}`);

  return { url, platform, track, title, company, notes };
}

async function smartPasteIntoModal() {
  const btn = document.getElementById('smartPasteBtn');
  if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
    showToast('Clipboard read unavailable — paste manually');
    return;
  }
  let text = '';
  try {
    text = await navigator.clipboard.readText();
  } catch {
    showToast('Clipboard access blocked — allow paste or long-press');
    return;
  }
  if (!text || !text.trim()) {
    showToast('Clipboard is empty');
    return;
  }

  const parsed = parseSmartPaste(text);
  if (parsed.url) document.getElementById('roleUrl').value = parsed.url;
  if (parsed.title) document.getElementById('roleTitle').value = parsed.title;
  if (parsed.company && (!document.getElementById('roleCompany').value.trim() || parsed.company)) {
    document.getElementById('roleCompany').value = parsed.company;
  }
  if (parsed.platform) document.getElementById('rolePlatform').value = parsed.platform;
  if (parsed.track) document.getElementById('roleTrack').value = parsed.track;
  const notesEl = document.getElementById('roleNotes');
  if (parsed.notes && !notesEl.value.trim()) {
    notesEl.value = parsed.notes;
  }

  haptic(8);
  if (btn) {
    btn.classList.add('pasted');
    clearTimeout(btn._pasteTimer);
    btn._pasteTimer = setTimeout(() => btn.classList.remove('pasted'), 1300);
  }
  const summaryParts = ['Pasted'];
  if (parsed.platform && parsed.platform !== 'Other') summaryParts.push(parsed.platform);
  if (parsed.track && parsed.track !== 'Other') summaryParts.push(parsed.track);
  showToast(summaryParts.length > 1 ? summaryParts.join(' · ') : 'Clipboard details extracted');
}

// ---------------- Init ----------------
async function init() {
  applyTheme(state.prefs.theme);
  document.getElementById('ghUsernameInput').value = state.prefs.username;
  document.getElementById('ghTokenInput').value = state.prefs.token || '';
  updatePatStatusLabel();
  refreshQuickCopyUI();
  document.getElementById('jobTimeInput').value = state.prefs.jobTime;
  document.getElementById('pushTimeInput').value = state.prefs.pushTime;

  updateHeaderAndCountdown();
  setInterval(() => {
    updateHeaderAndCountdown();
    checkDueInAppNotification();
  }, 30000);

  // Load curated feeds
  try {
    const res = await fetch('./data/feeds.json');
    state.feeds = await res.json();
    renderIdea(false);
    renderJobsView();
    renderHackathonsView();
    renderEvents();
  } catch {
    showToast('Could not load feeds.json');
  }

  renderTracker();
  fetchGitHub(false);
  fetchLiveOpportunities();
  handleIncomingShareTarget();

  // Navigation listeners
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
  document.querySelectorAll('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.goto));
  });

  // Top bar & Desktop Sidebar actions
  document.getElementById('liveStatusPill')?.addEventListener('click', () => {
    haptic(8);
    fetchGitHub(true);
  });
  document.getElementById('sidebarStatusPill')?.addEventListener('click', () => {
    haptic(8);
    fetchGitHub(true);
  });
  const toggleThemeAction = () => {
    haptic(8);
    const isDark = state.prefs.theme === 'dark' ||
      (state.prefs.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    applyTheme(isDark ? 'light' : 'dark');
  };
  document.getElementById('quickThemeBtn').addEventListener('click', toggleThemeAction);
  document.getElementById('sidebarThemeBtn')?.addEventListener('click', toggleThemeAction);
  document.getElementById('refreshBtn').addEventListener('click', () => {
    haptic(8);
    fetchGitHub(true);
  });
  document.getElementById('sidebarRefreshBtn')?.addEventListener('click', () => {
    haptic(8);
    fetchGitHub(true);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.getElementById('roleModal').classList.contains('open')) {
      closeModal();
      return;
    }
    if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (document.getElementById('tab-jobs').classList.contains('active')) {
        e.preventDefault();
        document.getElementById('jobsSearchInput')?.focus();
      } else if (document.getElementById('tab-hackathons').classList.contains('active')) {
        e.preventDefault();
        document.getElementById('hackSearchInput')?.focus();
      }
    }
  });
  document.getElementById('shuffleIdeaBtn').addEventListener('click', () => {
    haptic(8);
    renderIdea(true);
  });
  initPullToSync();

  // Unified Search, Filter & Sort — Jobs Tab
  const jobsSearchInput = document.getElementById('jobsSearchInput');
  const jobsSearchClear = document.getElementById('jobsSearchClear');
  const applyJobsSearch = debounce(() => {
    state.jobsQuery = jobsSearchInput ? jobsSearchInput.value : '';
    renderJobsView();
  }, 150);
  jobsSearchInput?.addEventListener('input', () => {
    jobsSearchClear?.classList.toggle('hidden', !jobsSearchInput.value);
    applyJobsSearch();
  });
  jobsSearchClear?.addEventListener('click', () => {
    haptic(8);
    if (jobsSearchInput) jobsSearchInput.value = '';
    jobsSearchClear.classList.add('hidden');
    state.jobsQuery = '';
    renderJobsView();
  });
  document.querySelectorAll('#trackChips .chip').forEach((c) => {
    c.addEventListener('click', () => {
      haptic(8);
      document.querySelectorAll('#trackChips .chip').forEach((x) => x.classList.remove('active'));
      c.classList.add('active');
      state.activeTrack = c.dataset.track;
      renderJobsView();
    });
  });
  document.querySelectorAll('#jobRegionChips .chip').forEach((c) => {
    c.addEventListener('click', () => {
      haptic(8);
      document.querySelectorAll('#jobRegionChips .chip').forEach((x) => x.classList.remove('active'));
      c.classList.add('active');
      state.jobsRegion = c.dataset.jobRegion;
      renderJobsView();
    });
  });
  document.getElementById('jobsSortSelect')?.addEventListener('change', (e) => {
    haptic(8);
    state.jobsSort = e.target.value;
    renderJobsView();
  });
  document.querySelectorAll('#jobsToolbar .seg').forEach((s) => {
    s.addEventListener('click', () => {
      haptic(8);
      document.querySelectorAll('#jobsToolbar .seg').forEach((x) => x.classList.remove('active'));
      s.classList.add('active');
      state.activeWindow = s.dataset.window;
      renderFeeds();
    });
  });
  document.getElementById('resetJobsFiltersBtn')?.addEventListener('click', resetJobsFilters);

  // Unified Search, Filter & Sort — Hackathons Tab
  const hackSearchInput = document.getElementById('hackSearchInput');
  const hackSearchClear = document.getElementById('hackSearchClear');
  const applyHackSearch = debounce(() => {
    state.hackQuery = hackSearchInput ? hackSearchInput.value : '';
    renderHackathonsView();
  }, 150);
  hackSearchInput?.addEventListener('input', () => {
    hackSearchClear?.classList.toggle('hidden', !hackSearchInput.value);
    applyHackSearch();
  });
  hackSearchClear?.addEventListener('click', () => {
    haptic(8);
    if (hackSearchInput) hackSearchInput.value = '';
    hackSearchClear.classList.add('hidden');
    state.hackQuery = '';
    renderHackathonsView();
  });
  document.querySelectorAll('#hackChips .chip').forEach((c) => {
    c.addEventListener('click', () => {
      haptic(8);
      document.querySelectorAll('#hackChips .chip').forEach((x) => x.classList.remove('active'));
      c.classList.add('active');
      state.activeHackCat = c.dataset.hackCat;
      renderHackathonsView();
    });
  });
  document.querySelectorAll('#hackModeChips .chip').forEach((c) => {
    c.addEventListener('click', () => {
      haptic(8);
      document.querySelectorAll('#hackModeChips .chip').forEach((x) => x.classList.remove('active'));
      c.classList.add('active');
      state.hackMode = c.dataset.hackMode;
      renderHackathonsView();
    });
  });
  document.querySelectorAll('#hackStatusChips .chip').forEach((c) => {
    c.addEventListener('click', () => {
      haptic(8);
      document.querySelectorAll('#hackStatusChips .chip').forEach((x) => x.classList.remove('active'));
      c.classList.add('active');
      state.hackStatus = c.dataset.hackStatus;
      renderHackathonsView();
    });
  });
  document.getElementById('hackSortSelect')?.addEventListener('change', (e) => {
    haptic(8);
    state.hackSort = e.target.value;
    renderHackathonsView();
  });
  document.getElementById('resetHackFiltersBtn')?.addEventListener('click', resetHackFilters);
  document.getElementById('openAddFromHacks')?.addEventListener('click', () => {
    openModal({
      id: '',
      title: '',
      company: '',
      platform: 'Devfolio',
      track: 'Hackathon',
      status: 'Saved',
      deadline: '',
      url: '',
      notes: ''
    });
  });
  document.querySelectorAll('#eventChips .chip').forEach((c) => {
    c.addEventListener('click', () => {
      document.querySelectorAll('#eventChips .chip').forEach((x) => x.classList.remove('active'));
      c.classList.add('active');
      state.activeEventCat = c.dataset.eventCat;
      renderEvents();
      renderLiveEvents();
    });
  });
  document.getElementById('openAddFromEvents')?.addEventListener('click', () => {
    openModal({
      id: '',
      title: '',
      company: '',
      platform: 'Unstop',
      track: 'Workshop',
      status: 'Saved',
      deadline: '',
      url: '',
      notes: ''
    });
  });
  document.querySelectorAll('#statusChips .chip').forEach((c) => {
    c.addEventListener('click', () => {
      document.querySelectorAll('#statusChips .chip').forEach((x) => x.classList.remove('active'));
      c.classList.add('active');
      state.activeStatus = c.dataset.status;
      renderTracker();
    });
  });

  // Quick Copy Links (Jobs tab)
  document.querySelectorAll('#quickCopyBar [data-copy-key]').forEach((btn) => {
    btn.addEventListener('click', () => copyQuickLink(btn.dataset.copyKey, btn));
  });

  // Tracker modal
  document.getElementById('smartPasteBtn')?.addEventListener('click', smartPasteIntoModal);
  document.getElementById('addRoleBtn').addEventListener('click', () => openModal());
  document.getElementById('openAddFromJobs').addEventListener('click', () => openModal());
  document.getElementById('closeModalBtn').addEventListener('click', closeModal);
  document.getElementById('cancelModalBtn').addEventListener('click', closeModal);
  document.getElementById('roleModal').addEventListener('click', (e) => {
    if (e.target.id === 'roleModal') closeModal();
  });
  document.getElementById('roleForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = document.getElementById('roleId').value;
    const entry = {
      id: id || `role-${Date.now()}`,
      title: document.getElementById('roleTitle').value.trim(),
      company: document.getElementById('roleCompany').value.trim(),
      platform: document.getElementById('rolePlatform').value,
      track: document.getElementById('roleTrack').value,
      status: document.getElementById('roleStatus').value,
      deadline: document.getElementById('roleDeadline').value,
      url: safeUrl(document.getElementById('roleUrl').value.trim()),
      notes: document.getElementById('roleNotes').value.trim()
    };
    if (id) {
      const idx = state.roles.findIndex((x) => x.id === id);
      if (idx !== -1) state.roles[idx] = entry;
    } else {
      state.roles.unshift(entry);
    }
    saveRoles();
    renderTracker();
    syncTrackedBadgesAndDueSoon();
    closeModal();
    switchTab('tab-tracker');
    showToast(id ? 'Role updated' : 'Role saved');
  });

  // Export / Import
  document.getElementById('exportBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state.roles, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `siliconpulse-tracker-${localDateKey()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('Backup exported');
  });
  document.getElementById('importInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data)) throw new Error('Invalid format');
      state.roles = data;
      saveRoles();
      renderTracker();
      syncTrackedBadgesAndDueSoon();
      showToast(`Imported ${data.length} roles`);
    } catch {
      showToast('Invalid JSON backup file');
    }
    e.target.value = '';
  });

  // Settings
  document.querySelectorAll('#themeSegmented .seg').forEach((s) => {
    s.addEventListener('click', () => applyTheme(s.dataset.themeChoice));
  });
  document.getElementById('toggleTokenBtn')?.addEventListener('click', () => {
    const inp = document.getElementById('ghTokenInput');
    const btn = document.getElementById('toggleTokenBtn');
    const showing = inp.type === 'text';
    inp.type = showing ? 'password' : 'text';
    btn.textContent = showing ? 'Show' : 'Hide';
  });
  document.getElementById('clearTokenBtn')?.addEventListener('click', () => {
    haptic(8);
    state.prefs.token = '';
    document.getElementById('ghTokenInput').value = '';
    savePrefs();
    clearGitHubEtags();
    updatePatStatusLabel();
    fetchGitHub(true);
    showToast('Token removed — back to public API');
  });
  document.getElementById('saveUserBtn').addEventListener('click', () => {
    const val = document.getElementById('ghUsernameInput').value.trim();
    if (!val) return;
    const tok = document.getElementById('ghTokenInput').value.trim();
    haptic(8);
    const changed = val !== state.prefs.username || tok !== (state.prefs.token || '');
    state.prefs.username = val;
    state.prefs.token = tok;
    savePrefs();
    if (changed) clearGitHubEtags();
    updatePatStatusLabel();
    updateHeaderAndCountdown();
    fetchGitHub(true);
  });
  document.getElementById('saveQuickCopyBtn')?.addEventListener('click', () => {
    haptic(8);
    state.prefs.quickLinks = {
      github: (document.getElementById('qcGithubInput').value || '').trim(),
      linkedin: (document.getElementById('qcLinkedinInput').value || '').trim(),
      resume: (document.getElementById('qcResumeInput').value || '').trim(),
      email: (document.getElementById('qcEmailInput').value || '').trim()
    };
    savePrefs();
    refreshQuickCopyUI();
    showToast('Quick copy links saved');
  });
  document.getElementById('jobTimeInput').addEventListener('change', (e) => {
    state.prefs.jobTime = e.target.value || '09:00';
    savePrefs();
    updateHeaderAndCountdown();
  });
  document.getElementById('pushTimeInput').addEventListener('change', (e) => {
    state.prefs.pushTime = e.target.value || '21:00';
    savePrefs();
    updateHeaderAndCountdown();
  });
  document.getElementById('downloadIcsBtn').addEventListener('click', downloadDailyAlarms);
  document.getElementById('quickIcsBtn').addEventListener('click', downloadDailyAlarms);
  document.getElementById('notifyPermBtn').addEventListener('click', enableWebAlerts);

  // PWA Install Prompt (Chrome Android)
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
    document.getElementById('installBanner').classList.remove('hidden');
  });
  document.getElementById('installAppBtn').addEventListener('click', async () => {
    if (!state.deferredInstallPrompt) return;
    state.deferredInstallPrompt.prompt();
    const { outcome } = await state.deferredInstallPrompt.userChoice;
    if (outcome === 'accepted') {
      document.getElementById('installBanner').classList.add('hidden');
      showToast('SiliconPulse installed!');
    }
    state.deferredInstallPrompt = null;
  });

  // System theme reactivity
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (state.prefs.theme === 'system') applyTheme('system');
  });

  // Register Service Worker & auto-refresh once when an update replaces an existing controller
  if ('serviceWorker' in navigator) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let swReloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController && !swReloaded) {
        swReloaded = true;
        window.location.reload();
      }
    });
    navigator.serviceWorker.register('./sw.js')
      .then((reg) => { reg.update().catch(() => {}); })
      .catch(() => {});
  }
}

init();
