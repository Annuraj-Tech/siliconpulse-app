/* SiliconPulse — Local-first PWA for Annuraj (iQOO Z10 Lite 5G) */

const STORAGE_KEYS = {
  prefs: 'sp_prefs_v1',
  roles: 'sp_roles_v1',
  ghCache: 'sp_gh_cache_v1',
  ideaIdx: 'sp_idea_idx_v1'
};

const DEFAULT_PREFS = {
  username: 'Annuraj-Tech',
  theme: 'system',
  jobTime: '09:00',
  pushTime: '21:00',
  alertsEnabled: false
};

const STATUS_CYCLE = ['Saved', 'Applied', 'Interview', 'Offer'];

let state = {
  prefs: loadJSON(STORAGE_KEYS.prefs, DEFAULT_PREFS),
  roles: loadJSON(STORAGE_KEYS.roles, []),
  feeds: { platforms: [], portals: [], eventFeeds: [], flagshipEvents: [], ideas: [] },
  live: { updatedAt: null, internships: [], events: [] },
  activeTrack: 'All',
  activeWindow: 'day',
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

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  requestAnimationFrame(() => el.classList.add('show'));
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.classList.add('hidden'), 260);
  }, 2400);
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
}

// ---------------- Theme ----------------
function applyTheme(choice) {
  state.prefs.theme = choice;
  savePrefs();
  document.documentElement.setAttribute('data-theme', choice);

  const isDark = choice === 'dark' ||
    (choice === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);

  document.getElementById('themeColorMeta').setAttribute('content', isDark ? '#0b1120' : '#f6f7fb');

  // Update top-bar icon
  const icon = document.getElementById('themeIcon');
  icon.innerHTML = isDark
    ? '<circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/>'
    : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>';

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
  document.getElementById('dateSub').textContent = now.toLocaleDateString('en-IN', {
    weekday: 'short', day: 'numeric', month: 'short'
  });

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

// ---------------- GitHub Live Tracking ----------------
function computePushStats(events) {
  const activeTypes = new Set(['PushEvent', 'CreateEvent', 'PullRequestEvent', 'ReleaseEvent']);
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
      if (ev.type === 'PushEvent' && k === todayKey) {
        const cnt = (ev.payload && Array.isArray(ev.payload.commits)) ? Math.max(1, ev.payload.commits.length) : 1;
        todayPushes += cnt;
      } else if (ev.type === 'CreateEvent' && k === todayKey) {
        todayPushes += 1;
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
        detail,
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

  return { pushedToday: daySet.has(todayKey), todayPushes, streak, recent };
}

function renderGitHubData(user, stats, fromCache = false) {
  const pill = document.getElementById('ghStatusPill');
  const ring = document.getElementById('ghStatusRing');
  const headline = document.getElementById('ghHeadline');
  const sub = document.getElementById('ghSubtext');

  pill.className = 'pill ' + (stats.pushedToday ? 'ok' : 'warn');
  pill.textContent = stats.pushedToday ? '✓ Pushed Today' : '• Push Pending';

  ring.className = 'status-ring ' + (stats.pushedToday ? 'ok' : 'warn');
  document.getElementById('ghStreakNum').textContent = String(stats.streak);
  document.getElementById('ghTodayCount').textContent = String(stats.todayPushes);
  document.getElementById('ghRepoCount').textContent = user?.public_repos ?? '—';

  if (stats.pushedToday) {
    headline.textContent = 'Streak secured for today';
    sub.textContent = `Nice work! ${stats.todayPushes} push action${stats.todayPushes === 1 ? '' : 's'} logged today.`;
  } else {
    headline.textContent = 'No push yet today';
    sub.textContent = 'Commit one RTL block, testbench, or doc update before midnight.';
  }

  document.getElementById('ghSyncNote').textContent = fromCache
    ? 'Showing cached offline data. Pull down or tap refresh when online.'
    : `Live sync OK · Streak based on recent public GitHub events (~90 days).`;

  // Morph OriginOS Live Status Pill
  if (fromCache) {
    updateLivePill('offline', stats.streak);
  } else {
    updateLivePill(stats.pushedToday ? 'ok' : 'warn', stats.streak);
  }

  const list = document.getElementById('recentEventsList');
  if (!stats.recent.length) {
    list.innerHTML = '<p class="muted small empty-msg">No recent public push events found.</p>';
    return;
  }
  list.innerHTML = stats.recent.map((item) => `
    <a class="list-item" href="${escapeHTML(item.url)}" target="_blank" rel="noopener">
      <div class="list-item-main">
        <strong>${escapeHTML(item.repo)}</strong>
        <span>${escapeHTML(item.detail)} · ${escapeHTML(item.time)}</span>
      </div>
      <span class="chevron">↗</span>
    </a>
  `).join('');
}

async function fetchGitHub(forceToast = false) {
  const btn = document.getElementById('refreshBtn');
  btn.classList.add('spinning');
  if (state.lastGhMode === 'syncing') updateLivePill('syncing', 0);
  const username = encodeURIComponent(state.prefs.username.trim() || 'Annuraj-Tech');
  try {
    const [uRes, eRes] = await Promise.all([
      fetch(`https://api.github.com/users/${username}`),
      fetch(`https://api.github.com/users/${username}/events/public?per_page=100`)
    ]);
    if (!uRes.ok || !eRes.ok) throw new Error(`GitHub API HTTP ${uRes.status}/${eRes.status}`);
    const user = await uRes.json();
    const events = await eRes.json();
    const stats = computePushStats(Array.isArray(events) ? events : []);
    localStorage.setItem(STORAGE_KEYS.ghCache, JSON.stringify({ user, stats, ts: Date.now() }));
    renderGitHubData(user, stats, false);
    if (forceToast) showToast('GitHub status synced');
  } catch (err) {
    const cached = localStorage.getItem(STORAGE_KEYS.ghCache);
    if (cached) {
      const parsed = JSON.parse(cached);
      renderGitHubData(parsed.user, parsed.stats, true);
      if (forceToast) showToast('Offline — showing cached data');
    } else {
      updateLivePill('offline', 0);
      document.getElementById('ghStatusPill').textContent = 'Offline';
      document.getElementById('ghHeadline').textContent = 'Could not reach GitHub';
      document.getElementById('ghSubtext').textContent = 'Check your connection or API rate limit and tap Refresh.';
      document.getElementById('recentEventsList').innerHTML = '<p class="muted small empty-msg">Unavailable offline.</p>';
    }
  } finally {
    btn.classList.remove('spinning');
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

// ---------------- Internships Feeds ----------------
function renderFeeds() {
  const list = document.getElementById('platformFeedsList');
  const filtered = state.feeds.platforms.filter(
    (p) => state.activeTrack === 'All' || p.track === state.activeTrack
  );
  list.innerHTML = filtered.map((p) => {
    const href = state.activeWindow === 'day' ? p.urlDay : p.urlWeek;
    return `
      <a class="card feed-card" href="${escapeHTML(href)}" target="_blank" rel="noopener">
        <div class="feed-top">
          <span class="feed-badge">${escapeHTML(p.badge)}</span>
          <span class="feed-track">${escapeHTML(p.track)} · ${state.activeWindow === 'day' ? '24h' : '7d'} ↗</span>
        </div>
        <h3>${escapeHTML(p.name)}</h3>
        <p class="muted small">${escapeHTML(p.subtitle)}</p>
      </a>
    `;
  }).join('');

  const portals = document.getElementById('portalsList');
  portals.innerHTML = state.feeds.portals.map((c) => `
    <a class="list-item" href="${escapeHTML(c.url)}" target="_blank" rel="noopener">
      <div class="list-item-main">
        <strong>${escapeHTML(c.name)}</strong>
        <span>${escapeHTML(c.focus)}</span>
      </div>
      <span class="chevron">↗</span>
    </a>
  `).join('');
}

// ---------------- Hackathons, Workshops & Events ----------------
function renderEvents() {
  const list = document.getElementById('eventFeedsList');
  if (!list) return;
  const eventFeeds = state.feeds.eventFeeds || [];
  const filtered = eventFeeds.filter(
    (e) => state.activeEventCat === 'All' || e.category === state.activeEventCat
  );
  list.innerHTML = filtered.map((e) => `
    <a class="card feed-card" href="${escapeHTML(e.url)}" target="_blank" rel="noopener">
      <div class="feed-top">
        <span class="feed-badge">${escapeHTML(e.badge)}</span>
        <span class="feed-track">${escapeHTML(e.category)} · ${escapeHTML(e.type)} ↗</span>
      </div>
      <h3>${escapeHTML(e.name)}</h3>
      <p class="muted small">${escapeHTML(e.subtitle)}</p>
    </a>
  `).join('');

  const flagship = document.getElementById('flagshipEventsList');
  const flagshipItems = (state.feeds.flagshipEvents || []).filter(
    (f) => state.activeEventCat === 'All' || f.category === state.activeEventCat
  );
  flagship.innerHTML = flagshipItems.length
    ? flagshipItems.map((f) => `
      <a class="list-item" href="${escapeHTML(f.url)}" target="_blank" rel="noopener">
        <div class="list-item-main">
          <strong>${escapeHTML(f.name)}</strong>
          <span>${escapeHTML(f.focus)}</span>
        </div>
        <span class="chevron">↗</span>
      </a>
    `).join('')
    : '<p class="muted small empty-msg">No flagship entries in this filter — tap All to view every program.</p>';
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

function buildLiveCardHTML(item, idx, kind) {
  const metaParts = [item.org, item.location, item.date || item.deadline].filter(Boolean);
  return `
    <div class="card live-card">
      <div class="feed-top">
        <span class="verified-badge">Verified Live</span>
        <span class="feed-track">${escapeHTML(kind === 'internship' ? item.track : item.category)} · ${escapeHTML(item.platform)}</span>
      </div>
      <h3>${escapeHTML(item.title)}</h3>
      <div class="live-card-meta">${metaParts.map((m) => `<span>${escapeHTML(m)}</span>`).join('')}</div>
      ${item.summary ? `<p class="muted small">${escapeHTML(item.summary)}</p>` : ''}
      <div class="live-card-actions">
        <a class="text-btn" href="${escapeHTML(item.url)}" target="_blank" rel="noopener">Open Posting ↗</a>
        <button class="btn subtle small" data-track-live="${kind}:${idx}">+ Track</button>
      </div>
    </div>
  `;
}

function bindLiveTrackButtons(container, items, kind) {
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
        track: kind === 'internship' ? (item.track || 'VLSI / RTL') : (item.category === 'Workshops' ? 'Workshop' : 'Hackathon'),
        status: 'Saved',
        deadline: /^\d{4}-\d{2}-\d{2}$/.test(item.deadline || '') ? item.deadline : '',
        url: item.url,
        notes: item.summary || ''
      });
    });
  });
}

function renderLiveInternships() {
  const list = document.getElementById('liveInternshipsList');
  const pill = document.getElementById('liveJobsSyncPill');
  if (!list || !pill) return;

  const updatedLabel = formatRelativeUpdate(state.live.updatedAt);
  const all = Array.isArray(state.live.internships) ? state.live.internships : [];
  const filtered = all.filter((item) => state.activeTrack === 'All' || item.track === state.activeTrack);

  pill.textContent = all.length ? `${filtered.length} Live · ${updatedLabel}` : updatedLabel;
  pill.className = 'pill micro-pill ' + (all.length ? 'ok' : '');

  if (!filtered.length) {
    list.innerHTML = `<div class="card"><p class="muted small empty-msg">${
      all.length
        ? 'No verified live internships match this track right now — tap All or check the live job feeds below.'
        : 'GitHub Actions refreshes verified HTTP-200 listings every 12 hours. Use the live portal feeds below anytime.'
    }</p></div>`;
    return;
  }

  list.innerHTML = filtered.map((item, idx) => buildLiveCardHTML(item, idx, 'internship')).join('');
  bindLiveTrackButtons(list, filtered, 'internship');
}

function renderLiveEvents() {
  const list = document.getElementById('liveEventsList');
  const pill = document.getElementById('liveEventsSyncPill');
  if (!list || !pill) return;

  const updatedLabel = formatRelativeUpdate(state.live.updatedAt);
  const all = Array.isArray(state.live.events) ? state.live.events : [];
  const filtered = all.filter((item) => state.activeEventCat === 'All' || item.category === state.activeEventCat);

  pill.textContent = all.length ? `${filtered.length} Live · ${updatedLabel}` : updatedLabel;
  pill.className = 'pill micro-pill ' + (all.length ? 'ok' : '');

  if (!filtered.length) {
    list.innerHTML = `<div class="card"><p class="muted small empty-msg">${
      all.length
        ? 'No verified live events match this category right now — tap All or explore the platforms below.'
        : 'GitHub Actions refreshes verified HTTP-200 hackathons & events every 12 hours. Use the live event feeds below anytime.'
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
  renderLiveEvents();
}

// ---------------- Tracker CRUD ----------------
function renderTracker() {
  const counts = { Saved: 0, Applied: 0, Interview: 0, Offer: 0 };
  for (const r of state.roles) counts[r.status] = (counts[r.status] || 0) + 1;
  document.getElementById('statSaved').textContent = String(counts.Saved);
  document.getElementById('statApplied').textContent = String(counts.Applied);
  document.getElementById('statInterview').textContent = String(counts.Interview + counts.Offer);

  const visible = state.roles.filter((r) => state.activeStatus === 'All' || r.status === state.activeStatus);
  const el = document.getElementById('trackerList');

  if (!visible.length) {
    el.innerHTML = `<div class="card"><p class="muted small empty-msg">No internships here yet. Tap <strong>+ Add</strong> to save a role from LinkedIn, Unstop, or a career portal.</p></div>`;
    return;
  }

  el.innerHTML = visible.map((r) => `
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
          ${r.deadline ? `<span>Due: ${escapeHTML(r.deadline)}</span>` : ''}
        </div>
        ${r.notes ? `<p class="tracker-notes">${escapeHTML(r.notes)}</p>` : ''}
        <div class="tracker-actions">
          ${r.url ? `<a class="text-btn" href="${escapeHTML(r.url)}" target="_blank" rel="noopener">Open ↗</a>` : ''}
          <button class="text-btn" data-edit="${escapeHTML(r.id)}">Edit</button>
          <button class="text-btn danger" data-del="${escapeHTML(r.id)}">Delete</button>
        </div>
      </div>
    </div>
  `).join('');

  el.querySelectorAll('[data-cycle]').forEach((btn) => {
    btn.addEventListener('click', () => cycleRoleStatus(btn.dataset.cycle));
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
  haptic(8);
  const wrap = document.querySelector(`[data-role-wrap="${CSS.escape(roleId)}"]`);
  if (wrap) {
    wrap.style.maxHeight = `${wrap.offsetHeight}px`;
    requestAnimationFrame(() => wrap.classList.add('removing'));
    setTimeout(() => {
      state.roles = state.roles.filter((x) => x.id !== roleId);
      saveRoles();
      renderTracker();
      showToast('Removed from tracker');
    }, 260);
  } else {
    state.roles = state.roles.filter((x) => x.id !== roleId);
    saveRoles();
    renderTracker();
    showToast('Removed from tracker');
  }
}

// ---------------- Horizontal Swipe Gestures (Tracker Cards) ----------------
function bindTrackerSwipeGestures(container) {
  const THRESHOLD = 84;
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

      if (!lockedHorizontal) {
        if (Math.abs(moveY) > 10 && Math.abs(moveY) > Math.abs(moveX)) {
          active = false;
          return;
        }
        if (Math.abs(moveX) > 10 && Math.abs(moveX) > Math.abs(moveY)) {
          lockedHorizontal = true;
          card.classList.add('dragging');
        } else {
          return;
        }
      }

      dx = Math.max(-140, Math.min(140, moveX * 0.92));
      card.style.transform = `translate3d(${dx}px, 0, 0)`;
      wrap.classList.toggle('show-right', dx > 20);
      wrap.classList.toggle('show-left', dx < -20);

      if (Math.abs(dx) >= THRESHOLD && !crossed) {
        crossed = true;
        haptic(8);
      } else if (Math.abs(dx) < THRESHOLD && crossed) {
        crossed = false;
      }
    }, { passive: true });

    const finishSwipe = () => {
      if (!active && !lockedHorizontal) return;
      card.classList.remove('dragging');
      if (dx >= THRESHOLD) {
        card.style.transform = 'translate3d(0, 0, 0)';
        wrap.classList.remove('show-right', 'show-left');
        cycleRoleStatus(roleId);
      } else if (dx <= -THRESHOLD) {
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

// ---------------- Init ----------------
async function init() {
  applyTheme(state.prefs.theme);
  document.getElementById('ghUsernameInput').value = state.prefs.username;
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
    renderFeeds();
    renderEvents();
  } catch {
    showToast('Could not load feeds.json');
  }

  renderTracker();
  fetchGitHub(false);
  fetchLiveOpportunities();

  // Navigation listeners
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
  document.querySelectorAll('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.goto));
  });

  // Top bar actions & OriginOS Live Status Pill
  document.getElementById('liveStatusPill')?.addEventListener('click', () => {
    haptic(8);
    fetchGitHub(true);
  });
  document.getElementById('quickThemeBtn').addEventListener('click', () => {
    haptic(8);
    const isDark = state.prefs.theme === 'dark' ||
      (state.prefs.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    applyTheme(isDark ? 'light' : 'dark');
  });
  document.getElementById('refreshBtn').addEventListener('click', () => {
    haptic(8);
    fetchGitHub(true);
  });
  document.getElementById('shuffleIdeaBtn').addEventListener('click', () => {
    haptic(8);
    renderIdea(true);
  });
  initPullToSync();

  // Filter chips
  document.querySelectorAll('#trackChips .chip').forEach((c) => {
    c.addEventListener('click', () => {
      document.querySelectorAll('#trackChips .chip').forEach((x) => x.classList.remove('active'));
      c.classList.add('active');
      state.activeTrack = c.dataset.track;
      renderFeeds();
      renderLiveInternships();
    });
  });
  document.querySelectorAll('.filter-bar .seg').forEach((s) => {
    s.addEventListener('click', () => {
      document.querySelectorAll('.filter-bar .seg').forEach((x) => x.classList.remove('active'));
      s.classList.add('active');
      state.activeWindow = s.dataset.window;
      renderFeeds();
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
      track: 'Hackathon',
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

  // Tracker modal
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
      url: document.getElementById('roleUrl').value.trim(),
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
  document.getElementById('saveUserBtn').addEventListener('click', () => {
    const val = document.getElementById('ghUsernameInput').value.trim();
    if (!val) return;
    state.prefs.username = val;
    savePrefs();
    updateHeaderAndCountdown();
    fetchGitHub(true);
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

  // Register Service Worker
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

init();
