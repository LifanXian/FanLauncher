/* FanLauncher — Frontend Controller (Wired to Real Electron IPC) */

const DISCORD_URL = 'https://discord.gg/s5qq4ZYKEq';

const NEWS_CATEGORY_META = {
  server: { label: 'Server', icon: 'bi-hdd-network-fill', cls: 'cat-server' },
  browser: { label: 'Browser', icon: 'bi-compass-fill', cls: 'cat-browser' },
  youtube: { label: 'Mod & YouTube', icon: 'bi-youtube', cls: 'cat-youtube' },
  launcher: { label: 'Launcher', icon: 'bi-rocket-takeoff-fill', cls: 'cat-launcher' },
  event: { label: 'Event', icon: 'bi-megaphone-fill', cls: 'cat-event' },
  partner: { label: 'Partner', icon: 'bi-patch-check-fill', cls: 'cat-partner' },
  influencer: { label: 'Influencer', icon: 'bi-stars', cls: 'cat-influencer' }
};

const FIREBASE_DB_URL = 'https://fanlauncher-forum-default-rtdb.asia-southeast1.firebasedatabase.app';
const FORUM_LIKED_KEY = 'fanlauncher_forum_liked_v2';
const FORUM_OWNED_KEY = 'fanlauncher_forum_owned_v2';

const FORUM_CATEGORY_META = {
  trending: { label: 'Trending', icon: 'bi-fire', cls: 'cat-trending' },
  modpack: { label: 'Forum Modpack', icon: 'bi-box-seam-fill', cls: 'cat-modpack' },
  umum: { label: 'Diskusi Umum', icon: 'bi-chat-dots-fill', cls: 'cat-umum' }
};

const RP_TIPS = [
  'Gunakan /me untuk mendeskripsikan aksi karakter dan /do untuk menjelaskan kondisi sekitar.',
  'Hormati FearRP: hargai nyawa karaktermu saat berada dalam ancaman senjata atau bahaya besar.',
  'Pisahkan informasi IC (di dalam karakter) dan OOC (di luar permainan) untuk menghindari MetaGaming.',
  'Simpan slot karakter berbeda di menu Nickname agar gampang pindah akun tanpa edit manual di SA-MP.',
  'FanLauncher membaca & menyinkronkan daftar Favorit langsung dengan file USERDATA.DAT milik SA-MP.'
];

const state = {
  version: '1.0.7',
  config: {},
  servers: [],
  history: [],
  news: [],
  newsFilter: 'all',
  newsSource: 'Memuat berita dari data/news.json...',
  newsUpdatedAt: '-',
  forumThreads: [],
  forumLikedIds: [],
  forumOwnedIds: [],
  forumLoading: false,
  forumError: '',
  forumFilter: 'trending',
  forumSelectedId: null,
  liveMap: {}, // key "ip:port" -> query result
  lastQueryAt: {}, // key "ip:port" -> timestamp ms
  serverImages: {}, // key "ip:port" -> image URL from weburl
  fetchingImages: new Set(),
  pingHistory: {}, // key -> array of numbers
  selectedKey: null,
  srvTab: 'favorites',
  userdata: null,
  registry: null,
  scan: null,
  pack: null,
  tenrpPack: null,
  installingPack: false,
  tenrpInstalling: false,
  tenrpInstalled: false,
  pendingLaunch: null,
  passwordCallback: null,
  tipTimer: null,
  autoCloseTimer: null,
  launchCompleted: false,
  isRefreshing: false,
  audioCtx: null,
  audioNodes: null,
  audioPlaying: false,
  audioMutedByUser: false
};

let newsAutoTimer = null;
let forumAutoTimer = null;
let lastNewsSignature = '';
let lastForumSignature = '';

const srvKey = (s) => `${String(s.ip).trim().toLowerCase()}:${Number(s.port)}`;
const $ = (id) => document.getElementById(id);

const PARTNER_SERVERS = [
  {
    ip: '82.47.140.10',
    port: 7774,
    hostname: '[VOICE] Ten Roleplay | update everyday',
    partner: true,
    partnerId: 'tenrp',
    partnerBadge: 'PARTNER',
    partnerOrder: 1
  },
  {
    ip: '31.58.143.154',
    port: 7010,
    hostname: 'TeraCity RolePlay',
    partner: true,
    partnerId: 'teracity',
    partnerBadge: 'PARTNER',
    partnerOrder: 2
  }
];

function applyPartnerServers(list) {
  const arr = Array.isArray(list) ? [...list] : [];

  PARTNER_SERVERS.forEach((p) => {
    const pk = srvKey(p);
    const existing = arr.find((s) => srvKey(s) === pk) || arr.find((s) => s.partnerId === p.partnerId);
    if (existing) {
      existing.partner = true;
      existing.partnerId = existing.partnerId || p.partnerId;
      existing.partnerBadge = existing.partnerBadge || p.partnerBadge;
      existing.partnerOrder = p.partnerOrder;
    } else {
      arr.push({ ...p, password: '', isFavorite: true });
    }
  });

  arr.sort((a, b) => {
    const oa = a.partnerOrder ?? (isPartnerServer(a) ? 50 : 999);
    const ob = b.partnerOrder ?? (isPartnerServer(b) ? 50 : 999);
    return oa - ob;
  });

  return arr;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isSafeImageUrl(url) {
  if (!url || typeof url !== 'string') return false;
  return /^(https?:\/\/|file:\/\/|data:image\/|\.\.?\/)/i.test(url.trim());
}

function isSafeExternalUrl(url) {
  if (!url || typeof url !== 'string') return false;
  return /^https?:\/\//i.test(url.trim());
}

function isPartnerServer(srv) {
  return Boolean(srv && (srv.partner || srv.partnerId));
}

function getPartnerBadgeHtml(srv, extraClass = '') {
  if (!isPartnerServer(srv)) return '';
  const label = String(srv.partnerBadge || 'PARTNER').trim() || 'PARTNER';
  return `<span class="partner-badge ${extraClass}"><i class="bi bi-patch-check-fill me-1"></i>${escapeHtml(label)}</span>`;
}

function toast(msg, kind = 'info') {
  const container = $('toast-container');
  if (!container) return;

  const iconMap = {
    ok: 'bi-check-circle-fill text-success',
    err: 'bi-exclamation-triangle-fill text-danger',
    info: 'bi-info-circle-fill text-info'
  };

  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.onclick = () => el.remove();

  const inner = document.createElement('div');
  inner.style.display = 'flex';
  inner.style.alignItems = 'center';
  inner.style.gap = '8px';

  const icon = document.createElement('i');
  icon.className = `bi ${iconMap[kind] || iconMap.info}`;
  icon.style.fontSize = '0.95rem';

  const text = document.createElement('span');
  text.textContent = msg;

  inner.appendChild(icon);
  inner.appendChild(text);
  el.appendChild(inner);
  container.appendChild(el);
  while (container.children.length > 2) {
    container.firstElementChild?.remove();
  }
  setTimeout(() => el.remove(), 3600);
}

function formatBytes(b) {
  if (!b || b <= 0) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(b) / Math.log(1024)), u.length - 1);
  return `${(b / Math.pow(1024, i)).toFixed(i >= 2 ? 1 : 0)} ${u[i]}`;
}

function applyWallpaper(url) {
  const safeUrl = isSafeImageUrl(url) ? url.trim() : '';
  const escaped = safeUrl.replace(/"/g, '\\"');
  const bg = safeUrl ? `url("${escaped}")` : `url("../../assets/wallpaper.png")`;
  if ($('wallpaper-bg')) $('wallpaper-bg').style.backgroundImage = bg;
  if ($('wp-preview')) $('wp-preview').style.backgroundImage = bg;
  document.querySelectorAll('.overlay-bg-img').forEach((el) => {
    el.style.backgroundImage = bg;
  });
}

// Mengganti background Hero Card Beranda saat server punya banner/foto (misal server partnership)
function applyHeroBackground(srv) {
  const heroCard = $('hero-name')?.closest('.hero-card, .hero-banner, .hero');
  if (!heroCard) return;

  const k = srv ? srvKey(srv) : '';
  const banner = (srv && (srv.bannerUrl || srv.imageUrl)) || (k ? state.serverImages[k] : '') || '';
  const safeBanner = isSafeImageUrl(banner) ? banner.trim() : '';

  if (safeBanner) {
    const escaped = safeBanner.replace(/"/g, '\\"');
    heroCard.style.backgroundImage = `linear-gradient(120deg, rgba(11,14,20,0.88) 0%, rgba(11,14,20,0.58) 55%, rgba(11,14,20,0.82) 100%), url("${escaped}")`;
    heroCard.style.backgroundSize = 'cover';
    heroCard.style.backgroundPosition = 'center';
    heroCard.classList.add('has-custom-banner');
  } else {
    heroCard.style.backgroundImage = '';
    heroCard.style.backgroundSize = '';
    heroCard.style.backgroundPosition = '';
    heroCard.classList.remove('has-custom-banner');
  }
}

// Menyelaraskan hasil scan folder GTA (format array asli maupun format object dari main.js)
function normalizeScan(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const gtaPath = raw.gtaPath || raw.path || '';
  const isArrFiles = Array.isArray(raw.files);
  const has = (key) => {
    if (isArrFiles) {
      const found = raw.files.find(
        (f) => f && String(f.name || '').toLowerCase() === key.toLowerCase()
      );
      return Boolean(found && found.exists);
    }
    return Boolean(raw.files && raw.files[key]);
  };

  const hasGta = Boolean(raw.hasGtaExe ?? (isArrFiles ? has('gta_sa.exe') : has('gta_sa')));
  const hasDll = Boolean(raw.hasSampDll ?? (isArrFiles ? has('samp.dll') : has('samp_dll')));
  const hasExe = Boolean(raw.hasSampExe ?? (isArrFiles ? has('samp.exe') : has('samp_exe')));
  const hasVoice = Boolean(raw.hasSampVoice ?? (isArrFiles ? has('sampvoice.asi') : has('sampvoice')));
  const hasCleo = Boolean(raw.hasCleo ?? (isArrFiles ? has('CLEO.asi') : has('cleo')));
  const hasMoon = Boolean(raw.hasMoonloader ?? (isArrFiles ? has('MoonLoader.asi') : has('moonloader')));
  const hasMod = Boolean(raw.hasModloader ?? (isArrFiles ? has('modloader.asi') : has('modloader')));
  const hasSf = Boolean(raw.hasSampfuncs ?? (isArrFiles ? has('SAMPFUNCS.asi') : has('sampfuncs')));

  const files = isArrFiles
    ? raw.files
    : [
        { name: 'gta_sa.exe', label: 'Executable Utama GTA SA', exists: hasGta, sizeText: hasGta ? 'Terdeteksi' : '' },
        { name: 'samp.dll', label: 'Library Inti SA-MP', exists: hasDll, sizeText: hasDll ? 'Terdeteksi' : '' },
        { name: 'samp.exe', label: 'Client Resmi SA-MP', exists: hasExe, sizeText: hasExe ? 'Terdeteksi' : '' },
        { name: 'sampvoice.asi', label: 'Plugin Voice Chat SA-MP', exists: hasVoice, sizeText: hasVoice ? 'Terdeteksi' : '' },
        { name: 'CLEO.asi', label: 'ASI Loader / CLEO', exists: hasCleo, sizeText: hasCleo ? 'Terdeteksi' : '' },
        { name: 'MoonLoader.asi', label: 'Script Engine Lua', exists: hasMoon, sizeText: hasMoon ? 'Terdeteksi' : '' },
        { name: 'modloader.asi', label: 'Mod Loader', exists: hasMod, sizeText: hasMod ? 'Terdeteksi' : '' },
        { name: 'SAMPFUNCS.asi', label: 'Plugin SAMPFUNCS', exists: hasSf, sizeText: hasSf ? 'Terdeteksi' : '' }
      ];

  const modDirs = Array.isArray(raw.modDirs)
    ? raw.modDirs
    : [
        { name: 'CLEO', exists: hasCleo, itemCount: null },
        { name: 'MoonLoader', exists: hasMoon, itemCount: null },
        { name: 'ModLoader', exists: hasMod, itemCount: null },
        { name: 'SAMPFUNCS', exists: hasSf, itemCount: null }
      ];

  const valid = Boolean(raw.valid ?? (hasGta && hasDll));
  const canLaunchBasic = Boolean(raw.canLaunchBasic ?? (valid && hasGta));

  return {
    ...raw,
    gtaPath,
    valid,
    canLaunchBasic,
    hasGtaExe: hasGta,
    hasSampDll: hasDll,
    hasSampExe: hasExe,
    hasSampVoice: hasVoice,
    files,
    modDirs
  };
}

// Mengganti icon server secara aman (Hero Beranda, Pilih Karakter, Loading Screen)
function applyServerImage(anchorId, url) {
  const anchor = $(anchorId);
  if (!anchor) return;
  const row =
    anchor.closest('.hero-top, .cs-brand, .load-server-badge') ||
    anchor.parentElement?.parentElement;
  if (!row || (row.id && row.id.startsWith('view-'))) return;

  const imgs = Array.from(row.querySelectorAll('img')).filter(
    (img) => !img.closest('.topbar, nav, header')
  );
  const img = imgs[0];
  if (!img) return;

  if (!img.dataset.defaultSrc) {
    img.dataset.defaultSrc = img.getAttribute('src') || img.src;
  }

  const validUrl = isSafeImageUrl(url) ? url.trim() : '';
  if (validUrl) {
    img.onerror = () => {
      img.onerror = null;
      img.src = img.dataset.defaultSrc;
    };
    img.src = validUrl;
  } else {
    img.onerror = null;
    img.src = img.dataset.defaultSrc;
  }
}

function refreshVisibleServerImages() {
  const list = state.servers;
  const activeSrv = list.find((s) => srvKey(s) === state.selectedKey) || list[0];
  applyServerImage('hero-name', activeSrv ? (state.serverImages[srvKey(activeSrv)] || activeSrv.imageUrl || activeSrv.bannerUrl) : '');
  applyHeroBackground(activeSrv || null);

  if (state.pendingLaunch) {
    const pk = srvKey(state.pendingLaunch);
    const pUrl = state.serverImages[pk] || '';
    if ($('overlay-charselect') && !$('overlay-charselect').classList.contains('hidden')) {
      applyServerImage('cs-server-name', pUrl);
    }
    if ($('overlay-loading') && !$('overlay-loading').classList.contains('hidden')) {
      applyServerImage('load-server-name', pUrl);
    }
  }
}

function maybeFetchServerImage(srv, q) {
  if (!window.fanAPI?.fetchServerImage || !q || !q.online) return;
  const k = srvKey(srv);
  if (state.serverImages[k] || state.fetchingImages.has(k)) return;
  state.fetchingImages.add(k);

  const weburl = (q.rules && (q.rules.weburl || q.rules.website)) || q.weburl || '';
  window.fanAPI
    .fetchServerImage(srv.ip, srv.port, weburl)
    .then((imgRes) => {
      if (imgRes && imgRes.ok && isSafeImageUrl(imgRes.imageUrl)) {
        state.serverImages[k] = imgRes.imageUrl;
        refreshVisibleServerImages();
      }
    })
    .catch(() => {})
    .finally(() => {
      state.fetchingImages.delete(k);
    });
}

function switchTab(tabId) {
  document.querySelectorAll('.nav-link').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabId));
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${tabId}`));
  if (tabId === 'servers') renderServerTable();
  if (tabId === 'news') {
    renderNewsView();
    loadNews(false, { silent: true, force: true }).catch(() => {});
  }
  if (tabId === 'forum') {
    renderForumView();
    fetchForumThreads({ silent: true }).catch(() => {});
  }
  if (tabId === 'files') renderFilesView();
  if (tabId === 'settings') populateSettingsForm();
}

// ==================== TOPBAR & SUMMARY ====================
function updateSummary() {
  const favs = state.servers;
  let totalPlayers = 0;
  let onlineCount = 0;
  for (const s of favs) {
    const q = state.liveMap[srvKey(s)];
    if (q && q.online) {
      totalPlayers += Number(q.players) || 0;
      onlineCount++;
    }
  }
  $('stat-players').textContent = totalPlayers.toLocaleString('id-ID');
  $('stat-servers').textContent = `${onlineCount}/${favs.length} online`;
  $('count-fav').textContent = favs.length;
  $('count-hist').textContent = state.history.length;
  $('home-subtitle').textContent = `${favs.length} server favorit • ${onlineCount} aktif merespons UDP`;
  $('display-nickname').textContent = state.config.nickname || 'Player';
  $('launcher-version').textContent = `FanLauncher v${state.version || '1.0.8'}`;
}

// ==================== HOME VIEW ====================
function renderHome() {
  updateSummary();
  const list = state.servers;
  if ((!state.selectedKey || !list.some((s) => srvKey(s) === state.selectedKey)) && list.length > 0 && state.srvTab !== 'history') {
    state.selectedKey = srvKey(list[0]);
  }
  const activeSrv = list.find((s) => srvKey(s) === state.selectedKey) || list[0];

  if (activeSrv) {
    const k = srvKey(activeSrv);
    const q = state.liveMap[k];
    const name = (q && q.online && q.hostname) ? q.hostname : (activeSrv.hostname || `${activeSrv.ip}:${activeSrv.port}`);
    $('hero-name').innerHTML = `${escapeHtml(name)} ${getPartnerBadgeHtml(activeSrv, 'partner-badge-hero')}`;
    $('hero-sub').textContent = `${activeSrv.ip}:${activeSrv.port}` + (q && q.online ? ` • ${q.gamemode} • ${q.language}` : (q ? ` • ${q.error || 'Offline'}` : ' • Belum di-query'));
    applyServerImage('hero-name', state.serverImages[k] || activeSrv.imageUrl || activeSrv.bannerUrl || '');
    applyHeroBackground(activeSrv);

    const partnerLink = PARTNER_SERVERS.find((p) => p.partnerId === activeSrv.partnerId)?.discord || '';
    const discordBtn = $('btn-partner-discord');
    discordBtn.classList.toggle('hidden', !partnerLink);
    discordBtn.dataset.externalUrl = partnerLink;

    const pingEl = $('hero-ping');
    pingEl.className = 'pill-stat';
    if (q && q.online) {
      pingEl.classList.add(q.ping < 100 ? 'online' : 'warn');
      pingEl.innerHTML = `<i class="dot"></i> ${Number(q.ping)} ms`;
      $('hero-players').innerHTML = `<i class="bi bi-people me-1"></i>${Number(q.players)} / ${Number(q.maxPlayers)} pemain`;
      const ver = (q.rules && q.rules.version) ? `SA-MP ${q.rules.version}` : 'SA-MP 0.3.7';
      $('hero-version').innerHTML = `<i class="bi bi-controller me-1"></i>${escapeHtml(ver)}`;
      const tags = [];
      if (isPartnerServer(activeSrv)) tags.push({ icon: 'bi-patch-check-fill', text: 'Official Partner' });
      if (q.rules && q.rules.mapname) tags.push({ icon: 'bi-geo-alt-fill', text: q.rules.mapname });
      if (q.rules && q.rules.weburl) tags.push({ icon: 'bi-globe2', text: q.rules.weburl });
      if (q.passworded) tags.push({ icon: 'bi-lock-fill', text: 'Terkunci' });
      const finalTags = tags.length ? tags : [{ icon: 'bi-map-fill', text: 'San Andreas' }];
      $('hero-tags').innerHTML = finalTags
        .map((t) => `<span class="tag-chip"><i class="bi ${t.icon} me-1"></i>${escapeHtml(t.text)}</span>`)
        .join('');
    } else {
      pingEl.innerHTML = `<i class="dot"></i> ${q ? 'Offline' : '-- ms'}`;
      $('hero-players').innerHTML = '<i class="bi bi-people me-1"></i>-- / -- pemain';
      $('hero-version').innerHTML = '<i class="bi bi-controller me-1"></i>SA-MP 0.3.7';
      $('hero-tags').innerHTML = isPartnerServer(activeSrv)
        ? '<span class="tag-chip"><i class="bi bi-patch-check-fill me-1"></i>Official Partner</span><span class="tag-chip"><i class="bi bi-map-fill me-1"></i>San Andreas</span>'
        : '<span class="tag-chip"><i class="bi bi-map-fill me-1"></i>San Andreas</span>';
    }
    $('btn-hero-connect').disabled = false;
  } else {
    $('hero-name').textContent = 'Belum Ada Server Favorit';
    $('hero-sub').textContent = 'Tambahkan IP server atau import file SA-MP USERDATA.DAT';
    applyServerImage('hero-name', '');
    applyHeroBackground(null);
    $('hero-ping').className = 'pill-stat';
    $('hero-ping').innerHTML = '<i class="dot"></i> -- ms';
    $('hero-players').innerHTML = '<i class="bi bi-people me-1"></i>-- / -- pemain';
    $('hero-version').innerHTML = '<i class="bi bi-controller me-1"></i>SA-MP 0.3.7';
    $('hero-tags').innerHTML = '<span class="tag-chip"><i class="bi bi-map-fill me-1"></i>San Andreas</span>';
    $('btn-hero-connect').disabled = true;
  }

  // Quick strip (max 6)
  const strip = $('home-quick-strip');
  strip.innerHTML = '';
  list.slice(0, 6).forEach((s) => {
    const k = srvKey(s);
    const q = state.liveMap[k];
    const btn = document.createElement('button');
    btn.className = `quick-card ${k === state.selectedKey ? 'selected' : ''}${isPartnerServer(s) ? ' is-partner' : ''}`;
    const displayName = (q && q.online && q.hostname) ? q.hostname : (s.hostname || s.ip);
    const rightMeta = q && q.online ? `${q.players}/${q.maxPlayers}` : (q ? 'Off' : '...');
    const leftMeta = q && q.online ? `${q.ping} ms` : `${s.ip}:${s.port}`;
    btn.innerHTML = `<div class="qc-name">${escapeHtml(displayName)} ${getPartnerBadgeHtml(s, 'partner-badge-sm')}</div><div class="qc-meta"><span>${escapeHtml(leftMeta)}</span><span>${escapeHtml(rightMeta)}</span></div>`;
    btn.onclick = () => {
      state.selectedKey = k;
      renderHome();
      if (!q) querySingleServer(s, true);
    };
    btn.ondblclick = () => initiateConnectFlow(s);
    strip.appendChild(btn);
  });

  // GTA Folder tile
  if (state.scan && state.scan.canLaunchBasic) {
    $('tile-gta-title').textContent = 'Folder GTA Siap';
    $('tile-gta-desc').textContent = state.scan.gtaPath;
  } else if (state.config.gtaPath) {
    $('tile-gta-title').textContent = 'Periksa Folder GTA';
    $('tile-gta-desc').textContent = `gta_sa.exe / samp.dll belum lengkap di ${state.config.gtaPath}`;
  } else {
    $('tile-gta-title').textContent = 'Pilih Folder GTA San Andreas';
    $('tile-gta-desc').textContent = 'Klik untuk mencari folder gta_sa.exe';
  }

  // Feed status
  if (state.userdata && state.userdata.exists) {
    $('feed-userdata-status').textContent = `Terdeteksi ${state.userdata.count} server di ${state.userdata.filePath}`;
  } else {
    $('feed-userdata-status').textContent = 'File USERDATA.DAT belum ditemukan. Anda bisa menambah IP server manual kapan saja.';
  }

  if (state.registry && state.registry.isWindows) {
    $('feed-registry-status').textContent = state.registry.gtaPath
      ? `GTA terdeteksi: ${state.registry.gtaPath} (Nick: ${state.registry.playerName || '-'})`
      : 'Registry SA-MP belum menunjuk folder gta_sa.exe.';
  } else {
    $('feed-registry-status').textContent = 'Berjalan di luar Windows (mode uji UI / pratinjau).';
  }
}

// ==================== NEWS VIEW (BERITA & PENGUMUMAN DARI data/news.json) ====================
function getNewsMeta(category) {
  return NEWS_CATEGORY_META[category] || NEWS_CATEGORY_META.server;
}

function getNewsSignature(items = []) {
  return items
    .map((n) => `${n.id}|${n.category}|${n.title}|${n.summary}|${n.date}|${n.image}|${n.url}|${n.featured}`)
    .join(';;');
}

async function loadNews(showToast = false, opts = {}) {
  const silent = Boolean(opts.silent);
  const btn = $('btn-news-refresh');

  if (!silent && btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="bi bi-arrow-repeat bi-spin me-1"></i>Memuat...';
  }

  try {
    if (window.fanAPI?.fetchNews) {
      const res = await window.fanAPI.fetchNews({ force: showToast || Boolean(opts.force) });
      if (res && res.ok && Array.isArray(res.items)) {
        const nextSig = getNewsSignature(res.items);
        const changed = nextSig !== lastNewsSignature;
        const isFirstLoad = lastNewsSignature === '';

        state.news = res.items;
        state.newsUpdatedAt = res.updatedAt || res.items[0]?.date || '-';
        state.newsSource = res.sourceLabel || 'Berita tersinkronisasi dari data/news.json.';
        lastNewsSignature = nextSig;

        if (changed) {
          renderNewsView();
          if (!isFirstLoad && silent) {
            toast('Ada pembaruan berita terbaru!', 'ok');
          }
        }
        if (showToast) toast(`Berhasil memuat ${res.items.length} berita terbaru.`, 'ok');
      } else if (!silent) {
        state.news = [];
        state.newsUpdatedAt = '-';
        state.newsSource = (res && res.error) || 'Berita belum tersedia di data/news.json.';
        renderNewsView();
        if (showToast) toast('Feed berita belum tersedia.', 'info');
      }
    } else if (!silent) {
      state.news = [];
      state.newsUpdatedAt = '-';
      state.newsSource = 'Handler berita belum tersedia di preload.js.';
      renderNewsView();
    }
  } catch {
    if (!silent) {
      state.news = [];
      state.newsUpdatedAt = '-';
      state.newsSource = 'Gagal memuat berita dari data/news.json.';
      renderNewsView();
      if (showToast) toast('Gagal memuat berita.', 'err');
    }
  } finally {
    if (!silent && btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="bi bi-arrow-clockwise me-1"></i>Muat Ulang';
    }
  }
}

function startNewsAutoRefresh(intervalMs = 60000) {
  if (newsAutoTimer) clearInterval(newsAutoTimer);
  newsAutoTimer = setInterval(() => {
    loadNews(false, { silent: true, force: true }).catch(() => {});
  }, intervalMs);
}

function renderNewsView() {
  const featuredEl = $('news-featured');
  const gridEl = $('news-grid');
  const emptyEl = $('news-empty');
  if (!featuredEl || !gridEl || !emptyEl) return;

  const totalEl = $('news-count-total');
  const updatedEl = $('news-last-updated');
  const sourceEl = $('news-source-status');
  if (totalEl) totalEl.textContent = String(state.news.length);
  if (updatedEl) updatedEl.textContent = state.newsUpdatedAt || '-';
  if (sourceEl) sourceEl.textContent = state.newsSource || '';

  const term = (($('news-search')?.value) || '').trim().toLowerCase();
  const filtered = state.news.filter((item) => {
    const catOk = state.newsFilter === 'all' || item.category === state.newsFilter;
    if (!catOk) return false;
    if (!term) return true;
    const hay = `${item.title || ''} ${item.summary || ''} ${item.category || ''} ${item.date || ''}`.toLowerCase();
    return hay.includes(term);
  });

  if (!filtered.length) {
    featuredEl.classList.add('hidden');
    featuredEl.innerHTML = '';
    gridEl.innerHTML = '';
    emptyEl.classList.remove('hidden');
    return;
  }

  emptyEl.classList.add('hidden');

  const showFeatured = state.newsFilter === 'all' && !term;
  const featuredItem = showFeatured ? (filtered.find((n) => n.featured) || filtered[0]) : null;
  const listItems = featuredItem ? filtered.filter((n) => n !== featuredItem) : filtered;

  if (featuredItem) {
    const meta = getNewsMeta(featuredItem.category);
    const imgSrc = isSafeImageUrl(featuredItem.image) ? featuredItem.image.trim() : '../../assets/wallpaper.png';
    const hasLink = isSafeExternalUrl(featuredItem.url);
    featuredEl.classList.remove('hidden');
    featuredEl.innerHTML = `
      <div class="news-featured-media">
        <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(featuredItem.title)}" />
      </div>
      <div class="news-featured-body">
        <div class="news-card-meta">
          <span class="news-badge ${meta.cls}"><i class="bi ${meta.icon}"></i>${escapeHtml(meta.label)}</span>
          <span class="news-date">${escapeHtml(featuredItem.date || '')}</span>
        </div>
        <h3 class="news-featured-title">${escapeHtml(featuredItem.title)}</h3>
        <p class="news-featured-text">${escapeHtml(featuredItem.summary)}</p>
        ${hasLink ? `
          <div class="news-card-actions">
            <button class="btn-crimson" data-external-url="${escapeHtml(featuredItem.url)}">
              <i class="bi bi-box-arrow-up-right me-1"></i>${escapeHtml(featuredItem.urlLabel || 'Buka Tautan')}
            </button>
          </div>
        ` : ''}
      </div>
    `;
  } else {
    featuredEl.classList.add('hidden');
    featuredEl.innerHTML = '';
  }

  gridEl.innerHTML = listItems.map((item) => {
    const meta = getNewsMeta(item.category);
    const hasImg = isSafeImageUrl(item.image);
    const hasLink = isSafeExternalUrl(item.url);
    const isWide = item.category !== 'browser' && (item.category === 'server' || item.category === 'partner' || Boolean(item.featured));
    return `
      <article class="news-card${isWide ? ' news-card-wide' : ''}">
        <div class="news-card-media">
          ${hasImg
            ? `<img src="${escapeHtml(item.image.trim())}" alt="${escapeHtml(item.title)}" />`
            : `<div class="news-card-media-fallback"><i class="bi ${meta.icon}"></i></div>`
          }
        </div>
        <div class="news-card-body">
          <div class="news-card-meta">
            <span class="news-badge ${meta.cls}"><i class="bi ${meta.icon}"></i>${escapeHtml(meta.label)}</span>
            <span class="news-date">${escapeHtml(item.date || '')}</span>
          </div>
          <div class="news-card-title">${escapeHtml(item.title)}</div>
          <p class="news-card-text">${escapeHtml(item.summary)}</p>
          ${hasLink ? `
            <div class="news-card-actions">
              <button class="btn-glass-sm" data-external-url="${escapeHtml(item.url)}">
                <i class="bi bi-box-arrow-up-right me-1"></i>${escapeHtml(item.urlLabel || 'Selengkapnya')}
              </button>
            </div>
          ` : ''}
        </div>
      </article>
    `;
  }).join('');
}

// ==================== FORUM KOMUNITAS (Firebase Realtime Database) ====================
function loadForumLocalIds(key) {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

function saveForumLocalIds(key, ids) {
  try {
    localStorage.setItem(key, JSON.stringify(ids));
  } catch {}
}

function normalizeForumReplies(rawReplies) {
  if (!rawReplies) return [];
  const arr = Array.isArray(rawReplies) ? rawReplies : Object.values(rawReplies);
  return arr
    .filter((r) => r && typeof r === 'object' && r.text)
    .sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0));
}

function normalizeForumMap(rawData) {
  if (!rawData || typeof rawData !== 'object') return [];
  return Object.entries(rawData)
    .map(([key, t]) => {
      if (!t || typeof t !== 'object') return null;
      return {
        id: String(t.id || key),
        category: String(t.category || 'umum'),
        title: String(t.title || ''),
        author: String(t.author || 'Player'),
        date: String(t.date || ''),
        createdAt: Number(t.createdAt) || 0,
        likes: Math.max(0, Number(t.likes) || 0),
        body: String(t.body || ''),
        replies: normalizeForumReplies(t.replies)
      };
    })
    .filter((t) => t && t.title && t.body)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

function getForumSignature(threads = []) {
  return threads
    .map((t) => {
      const rSig = (t.replies || []).map((r) => `${r.createdAt || ''}:${r.author || ''}:${r.text || ''}`).join(',');
      return `${t.id}|${t.likes}|${t.title}|${t.body}|${rSig}`;
    })
    .join(';;');
}

async function fetchForumThreads({ silent = false, showToast = false } = {}) {
  const btn = $('btn-forum-refresh');
  if (!silent) {
    state.forumLoading = true;
    state.forumError = '';
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<i class="bi bi-arrow-repeat bi-spin me-1"></i>Memuat...';
    }
  }

  try {
    const res = await fetch(`${FIREBASE_DB_URL}/forum.json?t=${Date.now()}`, {
      cache: 'no-store'
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const nextThreads = normalizeForumMap(data);
    const nextSig = getForumSignature(nextThreads);
    const changed = nextSig !== lastForumSignature;

    state.forumThreads = nextThreads;
    state.forumError = '';
    lastForumSignature = nextSig;

    if (state.forumSelectedId && !state.forumThreads.some((t) => t.id === state.forumSelectedId)) {
      state.forumSelectedId = state.forumThreads[0]?.id || null;
    } else if (!state.forumSelectedId && state.forumThreads.length) {
      state.forumSelectedId = state.forumThreads[0].id;
    }

    // Jika auto-refresh dan tidak ada perubahan data, jangan render ulang (scroll aman 100%)
    if (silent && !changed) {
      return;
    }

    // Simpan posisi scroll sebelum render ulang
    const forumListEl = $('forum-list');
    const prevListScroll = forumListEl ? forumListEl.scrollTop : 0;

    const repliesListEl = $('forum-replies-list');
    const prevRepliesScroll = repliesListEl ? repliesListEl.scrollTop : 0;

    const activeReplyInput = $('forum-reply-input');
    const isTypingReply = Boolean(activeReplyInput && document.activeElement === activeReplyInput);

    renderForumList();
    if ($('forum-list')) $('forum-list').scrollTop = prevListScroll;

    if (!isTypingReply) {
      renderForumDetail();
      if ($('forum-replies-list')) $('forum-replies-list').scrollTop = prevRepliesScroll;
    }

    if (showToast) toast(`Forum disinkronkan (${state.forumThreads.length} topik).`, 'ok');
  } catch (err) {
    state.forumError = 'Gagal terhubung ke server forum online.';
    if (!silent) {
      renderForumList();
      if (showToast) toast('Gagal memuat forum dari Firebase.', 'err');
    }
  } finally {
    state.forumLoading = false;
    if (!silent && btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="bi bi-arrow-clockwise me-1"></i>Muat Ulang';
    }
  }
}

function startForumAutoRefresh(intervalMs = 10000) {
  if (forumAutoTimer) clearInterval(forumAutoTimer);
  forumAutoTimer = setInterval(() => {
    if ($('view-forum')?.classList.contains('active')) {
      fetchForumThreads({ silent: true }).catch(() => {});
    }
  }, intervalMs);
}

function getForumAuthorName() {
  return (state.config && state.config.nickname) || $('display-nickname')?.textContent?.trim() || 'Player';
}

function getForumCatMeta(cat) {
  return FORUM_CATEGORY_META[cat] || FORUM_CATEGORY_META.trending;
}

function isForumThreadMine(thread) {
  if (!thread) return false;
  return state.forumOwnedIds.includes(thread.id);
}

function renderForumList() {
  const listEl = $('forum-list');
  if (!listEl) return;

  if (state.forumLoading && !state.forumThreads.length) {
    listEl.innerHTML = `
      <div class="empty-state glass-panel">
        <i class="bi bi-arrow-repeat bi-spin fs-4 d-block mb-2 opacity-50"></i>
        Memuat topik dari server forum...
      </div>
    `;
    return;
  }

  if (state.forumError && !state.forumThreads.length) {
    listEl.innerHTML = `
      <div class="empty-state glass-panel">
        <i class="bi bi-wifi-off fs-4 d-block mb-2 text-danger opacity-75"></i>
        ${escapeHtml(state.forumError)}<br />
        <small class="opacity-75">Periksa koneksi internet atau Rules Realtime Database.</small>
      </div>
    `;
    return;
  }

  const q = (($('forum-search')?.value) || '').trim().toLowerCase();
  let items = [...state.forumThreads];

  if (state.forumFilter === 'trending') {
    items.sort((a, b) => ((b.likes || 0) + (b.replies?.length || 0) * 2) - ((a.likes || 0) + (a.replies?.length || 0) * 2));
  } else {
    items = items.filter((t) => t.category === state.forumFilter);
  }

  if (q) {
    items = items.filter((t) =>
      `${t.title || ''} ${t.body || ''} ${t.author || ''}`.toLowerCase().includes(q)
    );
  }

  if (!items.length) {
    listEl.innerHTML = `
      <div class="empty-state glass-panel">
        <i class="bi bi-chat-square-dots fs-4 d-block mb-2 opacity-50"></i>
        Belum ada topik di kategori ini. Klik <strong>Buat Topik</strong> untuk memulai diskusi!
      </div>
    `;
    return;
  }

  listEl.innerHTML = items.map((t) => {
    const meta = getForumCatMeta(t.category);
    const replyCount = Array.isArray(t.replies) ? t.replies.length : 0;
    const isLiked = state.forumLikedIds.includes(t.id);
    return `
      <div class="forum-card ${t.id === state.forumSelectedId ? 'selected' : ''}" data-forum-id="${escapeHtml(t.id)}">
        <div class="forum-card-top">
          <span class="forum-badge ${meta.cls}"><i class="bi ${meta.icon}"></i>${escapeHtml(meta.label)}</span>
          <span class="news-date">${escapeHtml(t.date || '')}</span>
        </div>
        <div class="forum-card-title">${escapeHtml(t.title)}</div>
        <div class="forum-card-snippet">${escapeHtml(t.body)}</div>
        <div class="forum-card-meta">
          <span><i class="bi bi-person me-1"></i>${escapeHtml(t.author || 'Player')}</span>
          <div class="forum-stats">
            <span><i class="bi ${isLiked ? 'bi-heart-fill text-danger' : 'bi-heart'} me-1"></i>${Number(t.likes) || 0}</span>
            <span><i class="bi bi-chat-dots me-1"></i>${replyCount}</span>
          </div>
        </div>
      </div>
    `;
  }).join('');

  listEl.querySelectorAll('.forum-card').forEach((card) => {
    card.addEventListener('click', () => {
      state.forumSelectedId = card.dataset.forumId;
      renderForumList();
      renderForumDetail();
    });
  });
}

function renderForumDetail() {
  const detailEl = $('forum-detail');
  if (!detailEl) return;

  const thread = state.forumThreads.find((t) => t.id === state.forumSelectedId);
  if (!thread) {
    detailEl.innerHTML = `
      <div class="insp-placeholder">
        <i class="bi bi-chat-left-text fs-4 d-block mb-2 opacity-50"></i>
        ${state.forumThreads.length
          ? 'Pilih topik di sebelah kiri untuk membaca penjelasan dan mulai berdiskusi.'
          : 'Belum ada topik. Klik <strong>Buat Topik</strong> untuk memulai diskusi pertama!'}
      </div>
    `;
    return;
  }

  const meta = getForumCatMeta(thread.category);
  const isLiked = state.forumLikedIds.includes(thread.id);
  const canDelete = isForumThreadMine(thread);
  const replies = Array.isArray(thread.replies) ? thread.replies : [];
  const repliesHtml = replies.length
    ? replies.map((r) => `
        <div class="forum-reply-item">
          <div class="forum-reply-head">
            <span class="forum-reply-author">${escapeHtml(r.author || 'Player')}</span>
            <span class="forum-reply-time">${escapeHtml(r.time || '')}</span>
          </div>
          <div class="forum-reply-text">${escapeHtml(r.text || '')}</div>
        </div>
      `).join('')
    : '<div class="muted-sm" style="text-align:center; padding:18px 0;">Belum ada tanggapan. Jadilah yang pertama membalas!</div>';

  detailEl.innerHTML = `
    <div class="forum-detail-head">
      <div class="forum-detail-toprow">
        <span class="forum-badge ${meta.cls}"><i class="bi ${meta.icon}"></i>${escapeHtml(meta.label)}</span>
        <span class="news-date">${escapeHtml(thread.date || '')}</span>
      </div>
      <div class="forum-detail-title">${escapeHtml(thread.title)}</div>
      <div class="forum-detail-body">${escapeHtml(thread.body)}</div>
      <div class="forum-detail-actions">
        <div class="forum-action-group">
          <button id="btn-forum-like" class="mini-btn${isLiked ? ' is-liked' : ''}">
            <i class="bi ${isLiked ? 'bi-heart-fill text-danger' : 'bi-heart'} me-1"></i>${isLiked ? 'Disukai' : 'Suka'} (${Number(thread.likes) || 0})
          </button>
          ${canDelete ? `
            <button id="btn-forum-delete" class="mini-btn btn-delete-topic" title="Hapus topik ini">
              <i class="bi bi-trash3-fill me-1"></i>Hapus
            </button>
          ` : ''}
        </div>
        <span class="muted-sm"><i class="bi bi-person me-1"></i>Oleh ${escapeHtml(thread.author || 'Player')}</span>
      </div>
    </div>
    <div class="forum-replies-list" id="forum-replies-list">${repliesHtml}</div>
    <div class="forum-chat-box">
      <input id="forum-reply-input" type="text" class="text-input" placeholder="Tulis tanggapan atau chat kamu..." />
      <button id="btn-forum-send" class="btn-crimson">
        <i class="bi bi-send-fill me-1"></i>Kirim
      </button>
    </div>
  `;

  $('btn-forum-like')?.addEventListener('click', async () => {
    const likeBtn = $('btn-forum-like');
    if (likeBtn) likeBtn.disabled = true;

    const idx = state.forumLikedIds.indexOf(thread.id);
    const nextLiked = idx < 0;
    const prevLikes = Number(thread.likes) || 0;
    const nextLikes = nextLiked ? prevLikes + 1 : Math.max(0, prevLikes - 1);

    try {
      const res = await fetch(`${FIREBASE_DB_URL}/forum/${encodeURIComponent(thread.id)}.json`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ likes: nextLikes })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      if (nextLiked) state.forumLikedIds.push(thread.id);
      else state.forumLikedIds.splice(idx, 1);
      thread.likes = nextLikes;
      saveForumLocalIds(FORUM_LIKED_KEY, state.forumLikedIds);
      renderForumList();
      renderForumDetail();
    } catch {
      toast('Gagal memperbarui like di server.', 'err');
      if (likeBtn) likeBtn.disabled = false;
    }
  });

  $('btn-forum-delete')?.addEventListener('click', async () => {
    if (!canDelete) return;
    const delBtn = $('btn-forum-delete');
    if (delBtn) delBtn.disabled = true;

    try {
      const res = await fetch(`${FIREBASE_DB_URL}/forum/${encodeURIComponent(thread.id)}.json`, {
        method: 'DELETE'
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      state.forumThreads = state.forumThreads.filter((t) => t.id !== thread.id);
      state.forumLikedIds = state.forumLikedIds.filter((id) => id !== thread.id);
      state.forumOwnedIds = state.forumOwnedIds.filter((id) => id !== thread.id);
      state.forumSelectedId = state.forumThreads[0]?.id || null;
      saveForumLocalIds(FORUM_LIKED_KEY, state.forumLikedIds);
      saveForumLocalIds(FORUM_OWNED_KEY, state.forumOwnedIds);
      renderForumList();
      renderForumDetail();
      toast('Topik berhasil dihapus.', 'info');
    } catch {
      toast('Gagal menghapus topik dari server.', 'err');
      if (delBtn) delBtn.disabled = false;
    }
  });

  const sendReply = async () => {
    const input = $('forum-reply-input');
    const sendBtn = $('btn-forum-send');
    const text = (input?.value || '').trim();
    if (!text) return;

    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const reply = {
      author: getForumAuthorName(),
      time: `${hh}:${mm}`,
      createdAt: Date.now(),
      text
    };

    if (sendBtn) sendBtn.disabled = true;
    try {
      const res = await fetch(`${FIREBASE_DB_URL}/forum/${encodeURIComponent(thread.id)}/replies.json`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reply)
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      if (!Array.isArray(thread.replies)) thread.replies = [];
      thread.replies.push(reply);
      if (input) input.value = '';
      renderForumList();
      renderForumDetail();
      const list = $('forum-replies-list');
      if (list) list.scrollTop = list.scrollHeight;
    } catch {
      toast('Gagal mengirim balasan ke server.', 'err');
    } finally {
      if (sendBtn) sendBtn.disabled = false;
    }
  };

  $('btn-forum-send')?.addEventListener('click', sendReply);
  $('forum-reply-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      sendReply();
    }
  });
}

function renderForumView() {
  if (state.forumSelectedId && !state.forumThreads.some((t) => t.id === state.forumSelectedId)) {
    state.forumSelectedId = state.forumThreads[0]?.id || null;
  }
  renderForumList();
  renderForumDetail();
}

// ==================== SERVER BROWSER & INSPECTOR ====================
function getFilteredServers() {
  const base = state.srvTab === 'history' ? state.history : state.servers;
  const term = ($('srv-search').value || '').trim().toLowerCase();
  const notEmpty = $('flt-not-empty').checked;
  const notFull = $('flt-not-full').checked;
  const noPass = $('flt-no-pass').checked;

  return base.filter((s) => {
    const k = srvKey(s);
    const q = state.liveMap[k];
    const name = ((q && q.hostname) || s.hostname || '').toLowerCase();
    const mode = ((q && q.gamemode) || '').toLowerCase();
    const lang = ((q && q.language) || '').toLowerCase();
    const addr = k;

    if (term && !name.includes(term) && !mode.includes(term) && !lang.includes(term) && !addr.includes(term)) {
      return false;
    }
    if (notEmpty && (!q || !q.online || q.players <= 0)) return false;
    if (notFull && q && q.online && q.maxPlayers > 0 && q.players >= q.maxPlayers) return false;
    if (noPass && ((q && q.passworded) || s.password)) return false;
    return true;
  });
}

function renderServerTable() {
  const pool = state.srvTab === 'history' ? state.history : state.servers;
  const rows = getFilteredServers();
  const tbody = $('srv-tbody');
  tbody.innerHTML = '';
  $('srv-empty').classList.toggle('hidden', rows.length > 0);

  rows.forEach((s) => {
    const k = srvKey(s);
    const q = state.liveMap[k];
    const tr = document.createElement('tr');
    if (k === state.selectedKey) tr.classList.add('selected');
    if (isPartnerServer(s)) tr.classList.add('is-partner');

    const locked = (q && q.passworded) || !!s.password;
    const statusIcon = locked
      ? '<i class="bi bi-lock-fill text-warning" title="Terkunci password"></i>'
      : q && q.online
        ? '<i class="bi bi-circle-fill bi-glow-green" style="font-size:0.6rem" title="Online"></i>'
        : `<i class="bi bi-circle-fill text-secondary" style="font-size:0.6rem" title="${q ? 'Offline' : 'Belum di-query'}"></i>`;

    const host = (q && q.online && q.hostname) ? q.hostname : (s.hostname || `${s.ip}:${s.port}`);
    const players = q && q.online ? `${q.players} / ${q.maxPlayers}` : (q ? 'Offline' : '--');
    let pingClass = 'ping-off';
    let pingText = '--';
    if (q && q.online) {
      pingText = `${q.ping} ms`;
      pingClass = q.ping < 80 ? 'ping-good' : (q.ping < 180 ? 'ping-mid' : 'ping-bad');
    }
    const mode = q && q.online ? q.gamemode : '-';
    const lang = q && q.online ? q.language : '-';

    tr.innerHTML = `
      <td>${statusIcon}</td>
      <td title="${escapeHtml(host)}">${escapeHtml(host)} ${getPartnerBadgeHtml(s, 'partner-badge-sm')}</td>
      <td>${escapeHtml(players)}</td>
      <td class="${pingClass}">${escapeHtml(pingText)}</td>
      <td title="${escapeHtml(mode)}">${escapeHtml(mode)}</td>
      <td>${escapeHtml(lang)}</td>
    `;
    tr.onclick = () => {
      state.selectedKey = k;
      renderServerTable();
      renderInspector(s);
      const elapsed = Date.now() - (state.lastQueryAt[k] || 0);
      if (elapsed > 2000) querySingleServer(s, true);
    };
    tr.ondblclick = () => initiateConnectFlow(s);
    tbody.appendChild(tr);
  });

  const sel = rows.find((s) => srvKey(s) === state.selectedKey) || pool.find((s) => srvKey(s) === state.selectedKey) || null;
  renderInspector(sel);
}

function drawPingChart(values) {
  const canvas = $('ping-chart');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 1;
  [0.25, 0.5, 0.75].forEach((r) => {
    ctx.beginPath();
    ctx.moveTo(0, h * r);
    ctx.lineTo(w, h * r);
    ctx.stroke();
  });

  if (!values || values.length === 0) {
    ctx.fillStyle = 'rgba(148,163,184,0.6)';
    ctx.font = '11px Segoe UI';
    ctx.fillText('Belum ada sampel ping', 10, h / 2 + 4);
    return;
  }

  const maxVal = Math.max(120, ...values) * 1.15;
  const pts = values.map((v, i) => ({
    x: values.length === 1 ? w / 2 : (i / (values.length - 1)) * (w - 16) + 8,
    y: h - 8 - (v / maxVal) * (h - 16)
  }));

  if (pts.length > 1) {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(240, 15, 90, 0.30)');
    grad.addColorStop(1, 'rgba(240, 15, 90, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, h - 4);
    pts.forEach((pt) => ctx.lineTo(pt.x, pt.y));
    ctx.lineTo(pts[pts.length - 1].x, h - 4);
    ctx.closePath();
    ctx.fill();
  }

  ctx.strokeStyle = '#f00f5a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  pts.forEach((pt, i) => {
    if (i === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  ctx.stroke();

  const lastPt = pts[pts.length - 1];
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(lastPt.x, lastPt.y, 2.5, 0, Math.PI * 2);
  ctx.fill();

  const last = values[values.length - 1];
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '10px Consolas';
  ctx.fillText(`${last} ms`, 8, 14);
}

function renderInspector(srv) {
  if (!srv) {
    $('insp-empty').classList.remove('hidden');
    $('insp-content').classList.add('hidden');
    return;
  }
  $('insp-empty').classList.add('hidden');
  $('insp-content').classList.remove('hidden');

  const k = srvKey(srv);
  const q = state.liveMap[k];
  const isFav = state.servers.some((s) => srvKey(s) === k);

  const displayName = (q && q.online && q.hostname) ? q.hostname : (srv.hostname || srv.ip);
  $('insp-name').innerHTML = `${escapeHtml(displayName)} ${getPartnerBadgeHtml(srv, 'partner-badge-sm')}`;
  $('insp-addr').textContent = `${srv.ip}:${srv.port}`;

  const delBtn = $('btn-insp-delete');
  if (delBtn) {
    delBtn.disabled = !isFav;
    delBtn.style.opacity = isFav ? '1' : '0.45';
    delBtn.title = isFav ? 'Hapus dari daftar Favorit' : 'Hanya server di daftar Favorit yang dapat dihapus';
  }

  if (q && q.online) {
    $('insp-status').textContent = q.passworded ? 'Online (Locked)' : 'Online';
    $('insp-players').textContent = `${q.players} / ${q.maxPlayers}`;
    $('insp-ping').textContent = `${q.ping} ms`;
    $('insp-mode').textContent = q.gamemode || '-';
    $('insp-lang').textContent = q.language || '-';
  } else {
    $('insp-status').textContent = q ? (q.error || 'Offline') : 'Memeriksa...';
    $('insp-players').textContent = '-- / --';
    $('insp-ping').textContent = '-- ms';
    $('insp-mode').textContent = '-';
    $('insp-lang').textContent = '-';
  }

  drawPingChart(state.pingHistory[k] || []);

  // Rules
  const rulesBox = $('insp-rules');
  const rules = (q && q.rules) || {};
  const rEntries = Object.entries(rules);
  rulesBox.innerHTML = rEntries.length
    ? rEntries.map(([rk, rv]) => `<div class="rule-row"><span>${escapeHtml(rk)}</span><strong title="${escapeHtml(rv)}">${escapeHtml(rv)}</strong></div>`).join('')
    : '<div class="muted-sm">Tidak ada rules / belum dimuat.</div>';

  // Players
  const plBox = $('insp-players-list');
  const pList = (q && q.playerList) || [];
  if (pList.length) {
    plBox.innerHTML = pList.map((p) => `<div class="player-row"><span>${escapeHtml(p.name)}</span><span>${p.score} • ${p.ping}ms</span></div>`).join('');
  } else if (q && q.playersHiddenReason) {
    plBox.innerHTML = `<div class="muted-sm">${escapeHtml(q.playersHiddenReason)}</div>`;
  } else {
    plBox.innerHTML = '<div class="muted-sm">Daftar pemain kosong atau tidak tersedia.</div>';
  }
}

async function querySingleServer(srv, detailed = false) {
  const k = srvKey(srv);
  state.lastQueryAt[k] = Date.now();
  let res;
  try {
    res = await window.fanAPI.queryServer(srv.ip, srv.port, {
      includeRules: detailed,
      includePlayers: detailed
    });
  } catch (err) {
    res = { online: false, error: (err && err.message) || 'Gagal menghubungi server' };
  }

  state.liveMap[k] = res;
  window.fanWatch?.(srv, res);
  if (res && isSafeImageUrl(res.imageUrl)) {
    state.serverImages[k] = res.imageUrl;
  } else if (res && res.online) {
    maybeFetchServerImage(srv, res);
  }
  if (res && res.online && typeof res.ping === 'number') {
    const arr = state.pingHistory[k] || [];
    arr.push(res.ping);
    if (arr.length > 24) arr.shift();
    state.pingHistory[k] = arr;
  }
  updateSummary();
  renderHome();
  if ($('view-servers').classList.contains('active')) {
    renderServerTable();
  }
  return res;
}

async function refreshAllServers() {
  if (state.isRefreshing) return;
  if (!state.servers.length) {
    toast('Belum ada server di daftar Favorit.', 'info');
    return;
  }
  state.isRefreshing = true;
  const btnSrv = $('btn-srv-refresh');
  const btnHome = $('btn-home-refresh');
  if (btnSrv) {
    btnSrv.disabled = true;
    btnSrv.innerHTML = '<i class="bi bi-arrow-repeat bi-spin me-1"></i>Querying...';
  }
  if (btnHome) {
    btnHome.disabled = true;
    btnHome.innerHTML = '<i class="bi bi-arrow-repeat bi-spin me-1"></i>Memperbarui...';
  }

  try {
    const batchSize = 5;
    for (let i = 0; i < state.servers.length; i += batchSize) {
      const slice = state.servers.slice(i, i + batchSize);
      await Promise.all(slice.map((s) => querySingleServer(s, srvKey(s) === state.selectedKey)));
    }
    toast('Selesai memperbarui status live semua server.', 'ok');
  } catch {
    toast('Sebagian server gagal di-query.', 'err');
  } finally {
    state.isRefreshing = false;
    if (btnSrv) {
      btnSrv.disabled = false;
      btnSrv.innerHTML = '<i class="bi bi-arrow-clockwise me-1"></i>Refresh Semua';
    }
    if (btnHome) {
      btnHome.disabled = false;
      btnHome.innerHTML = '<i class="bi bi-arrow-clockwise me-1"></i>Refresh live ping';
    }
  }
}

// ==================== FILES, MODS & BUNDLED PACK VIEW ====================
function renderPackInfo() {
  const pack = state.pack;
  const scan = state.scan;
  const btn = $('btn-install-pack');
  const infoEl = $('pack-status-text');
  const compsEl = $('pack-components');

  if (btn && !btn.dataset.defaultHtml) {
    btn.dataset.defaultHtml = btn.innerHTML;
  }

  if (!pack || !pack.available) {
    if (infoEl) {
      infoEl.textContent = (pack && pack.error) || 'Folder paket bawaan (pack) belum tersedia di launcher.';
    }
    if (compsEl) compsEl.innerHTML = '';
    if (btn) {
      btn.disabled = true;
      if (!state.installingPack && btn.dataset.defaultHtml) {
        btn.innerHTML = btn.dataset.defaultHtml;
      }
    }
    return;
  }

  if (infoEl) {
    const base = `${pack.fileCount} file • ${formatBytes(pack.totalBytes)}`;
    if (scan && scan.hasSampExe && scan.hasSampDll && (!pack.hasSampVoice || scan.hasSampVoice)) {
      infoEl.textContent = `${base} • Sudah terpasang di folder GTA (klik untuk pasang ulang / timpa file).`;
    } else if (scan && scan.hasGtaExe && !scan.hasSampDll) {
      infoEl.textContent = `${base} • Folder GTA polos siap dipasang SA-MP, Voice Chat & Mod!`;
    } else if (state.config.gtaPath) {
      infoEl.textContent = `${base} • Siap dipasang ke ${state.config.gtaPath}`;
    } else {
      infoEl.textContent = `${base} • Pilih folder GTA San Andreas terlebih dahulu.`;
    }
  }

  if (compsEl) {
    const items = [
      { name: 'samp.exe', ok: Boolean(pack.hasSampExe) },
      { name: 'samp.dll', ok: Boolean(pack.hasSampDll) },
      { name: 'sampvoice.asi', ok: Boolean(pack.hasSampVoice) }
    ];
    compsEl.innerHTML = items
      .map((it) => `<div class="mod-chip ${it.ok ? 'ok' : ''}"><i class="bi ${it.ok ? 'bi-check-circle-fill' : 'bi-dash-circle'} me-1"></i>${escapeHtml(it.name)}</div>`)
      .join('');
  }

  if (btn) {
    btn.disabled = state.installingPack;
    if (state.installingPack) {
      btn.innerHTML = '<i class="bi bi-arrow-repeat bi-spin me-1"></i>Memasang...';
    } else if (scan && scan.hasSampExe && scan.hasSampDll && (!pack.hasSampVoice || scan.hasSampVoice)) {
      btn.innerHTML = '<i class="bi bi-arrow-repeat me-1"></i>Pasang Ulang Paket';
    } else {
      btn.innerHTML = btn.dataset.defaultHtml || '<i class="bi bi-box-seam-fill me-1"></i>Pasang Paket';
    }
  }
}

async function handleInstallPack() {
  if (state.installingPack) return;
  if (!window.fanAPI?.installPack) {
    return toast('Fitur pemasang paket belum tersedia di preload.js.', 'err');
  }
  if (!state.pack || !state.pack.available) {
    return toast((state.pack && state.pack.error) || 'Paket bawaan tidak ditemukan di launcher.', 'err');
  }
  if (!state.config.gtaPath) {
    return toast('Pilih folder GTA San Andreas terlebih dahulu.', 'err');
  }

  state.installingPack = true;
  renderPackInfo();
  renderTenrpPackInfo();

  const box = $('pack-progress-box');
  const stageEl = $('pack-stage-text');
  const pctEl = $('pack-pct');
  const barEl = $('pack-bar');
  const metaEl = $('pack-meta');

  if (box) box.classList.remove('hidden');
  if (stageEl) stageEl.textContent = 'Menyiapkan pemasangan paket...';
  if (pctEl) pctEl.textContent = '0%';
  if (barEl) barEl.style.width = '0%';
  if (metaEl) metaEl.textContent = '';

  try {
    const res = await window.fanAPI.installPack({ targetDir: state.config.gtaPath });
    if (res && res.ok) {
      state.config.gtaPath = res.targetDir || state.config.gtaPath;
      if (res.scan) state.scan = normalizeScan(res.scan);
      if (state.registry) {
        state.registry = { ...state.registry, gtaPath: state.config.gtaPath };
      }
      if (stageEl) stageEl.textContent = 'SA-MP, Voice Chat & Mod berhasil dipasang!';
      if (pctEl) pctEl.textContent = '100%';
      if (barEl) barEl.style.width = '100%';
      if (metaEl) {
        metaEl.textContent = `${res.copiedFiles} / ${res.totalFiles} file • ${formatBytes(res.totalBytes)}`;
      }
      toast(`Berhasil memasang ${res.copiedFiles} file (${formatBytes(res.totalBytes)}) ke folder GTA!`, 'ok');
      renderHome();
    } else {
      const msg = (res && res.error) || 'Gagal memasang paket ke folder GTA.';
      if (stageEl) stageEl.textContent = msg;
      toast(msg, 'err');
    }
  } catch (err) {
    const msg = (err && err.message) || 'Terjadi kesalahan saat memasang paket.';
    if (stageEl) stageEl.textContent = msg;
    toast(msg, 'err');
  } finally {
    state.installingPack = false;
    renderFilesView();
  }
}

// ==================== TEN ROLEPLAY (TenRP) PACK (TERPISAH DI FOLDER Tenpack/) ====================
function isTenrpReady(scan) {
  if (!scan || !scan.tenrpStatus) return false;
  return Boolean(scan.tenrpStatus.ready);
}

function renderTenrpPackInfo() {
  const pill = $('tenrp-status-badge') || $('tenrp-status-pill');
  const btnInstall = $('btn-tenrp-install');
  const btnCheck = $('btn-tenrp-check');
  const ready = isTenrpReady(state.scan);
  const packAvailable = Boolean(state.tenrpPack && state.tenrpPack.available);

  state.tenrpInstalled = ready;

  if (pill) {
    pill.className = `tenrp-status-pill ${ready ? 'is-installed' : 'is-pending'}`;
    pill.innerHTML = state.tenrpInstalling
      ? '<i class="bi bi-arrow-repeat bi-spin me-1"></i>Memasang...'
      : ready
        ? '<i class="bi bi-check-circle-fill me-1"></i>Sudah terpasang'
        : '<i class="bi bi-exclamation-circle me-1"></i>Belum terpasang';
  }

  if (btnCheck) {
    btnCheck.disabled = state.tenrpInstalling || state.installingPack;
  }

  if (btnInstall) {
    btnInstall.disabled = state.tenrpInstalling || state.installingPack || !packAvailable;
    if (state.tenrpInstalling) {
      btnInstall.innerHTML = '<i class="bi bi-arrow-repeat bi-spin me-1"></i>Memasang...';
    } else if (!packAvailable) {
      btnInstall.innerHTML = '<i class="bi bi-exclamation-triangle me-1"></i>Tenpack Kosong';
    } else if (ready) {
      btnInstall.innerHTML = '<i class="bi bi-arrow-repeat me-1"></i>Pasang Ulang File TenRP';
    } else {
      btnInstall.innerHTML = '<i class="bi bi-magic me-1"></i>Pasang File TenRP';
    }
  }
}

async function checkTenrpFiles() {
  if (!state.config.gtaPath) {
    return toast('Pilih folder GTA San Andreas terlebih dahulu.', 'err');
  }

  const btnCheck = $('btn-tenrp-check');
  if (btnCheck) {
    btnCheck.disabled = true;
    btnCheck.innerHTML = '<i class="bi bi-arrow-repeat bi-spin me-1"></i>Mengecek...';
  }

  try {
    const res = await window.fanAPI.scanGta(state.config.gtaPath);
    state.scan = normalizeScan(res);
    renderFilesView();
    renderHome();

    if (isTenrpReady(state.scan)) {
      toast('Semua file TenRP sudah lengkap di folder GTA!', 'ok');
    } else {
      const miss = state.scan?.tenrpStatus?.missing || [];
      const info = miss.length ? `Kurang: ${miss.join(', ')}` : 'File TenRP belum lengkap.';
      toast(`${info} Klik "Pasang File TenRP".`, 'info');
    }
  } catch {
    toast('Gagal mengecek file di folder GTA.', 'err');
  } finally {
    if (btnCheck) {
      btnCheck.disabled = false;
      btnCheck.innerHTML = '<i class="bi bi-arrow-repeat me-1"></i>Cek File';
    }
  }
}

async function handleInstallTenrp() {
  if (state.installingPack || state.tenrpInstalling) return;
  if (!window.fanAPI?.installTenrpPack) {
    return toast('Fitur pemasang Tenpack belum tersedia di preload.js.', 'err');
  }
  if (!state.tenrpPack || !state.tenrpPack.available) {
    return toast((state.tenrpPack && state.tenrpPack.error) || 'Folder paket TenRP (assets/Tenpack) kosong atau belum ditemukan.', 'err');
  }
  if (!state.config.gtaPath) {
    return toast('Pilih folder GTA San Andreas terlebih dahulu.', 'err');
  }

  state.tenrpInstalling = true;
  renderPackInfo();
  renderTenrpPackInfo();

  const box = $('tenrp-progress-box');
  const stageEl = $('tenrp-stage-text');
  const pctEl = $('tenrp-pct');
  const barEl = $('tenrp-bar');
  const metaEl = $('tenrp-meta');

  if (box) box.classList.remove('hidden');
  if (stageEl) stageEl.textContent = 'Menyalin file Ten Roleplay dari folder Tenpack...';
  if (pctEl) pctEl.textContent = '0%';
  if (barEl) barEl.style.width = '0%';
  if (metaEl) metaEl.textContent = '';

  try {
    const res = await window.fanAPI.installTenrpPack({ targetDir: state.config.gtaPath });
    if (res && res.ok) {
      if (res.scan) state.scan = normalizeScan(res.scan);
      if (stageEl) stageEl.textContent = 'File Ten Roleplay berhasil dipasang!';
      if (pctEl) pctEl.textContent = '100%';
      if (barEl) barEl.style.width = '100%';
      if (metaEl) {
        metaEl.textContent = `${res.copiedFiles} / ${res.totalFiles} file • ${formatBytes(res.totalBytes)}`;
      }
      toast(`Berhasil memasang ${res.copiedFiles} file TenRP (${formatBytes(res.totalBytes)}) ke folder GTA!`, 'ok');
      renderHome();
    } else {
      const msg = (res && res.error) || 'Gagal memasang file TenRP ke folder GTA.';
      if (stageEl) stageEl.textContent = msg;
      toast(msg, 'err');
    }
  } catch (err) {
    const msg = (err && err.message) || 'Terjadi kesalahan saat memasang file TenRP.';
    if (stageEl) stageEl.textContent = msg;
    toast(msg, 'err');
  } finally {
    state.tenrpInstalling = false;
    renderFilesView();
  }
}

function renderFilesView() {
  $('input-gta-path').value = state.config.gtaPath || '';
  $('input-modpack-url').value = state.config.modpackUrl || '';
  if (state.userdata) {
    $('files-userdata-path').textContent = `Lokasi: ${state.userdata.filePath || '-'} (${state.userdata.exists ? `${state.userdata.count} server` : 'belum ada'})`;
  }

  renderPackInfo();
  renderTenrpPackInfo();

  const checklist = $('file-checklist');
  const modList = $('mod-dir-list');
  const scan = state.scan;
  if (!scan || !Array.isArray(scan.files) || !scan.files.length) {
    checklist.innerHTML = '<div class="muted-sm">Pilih folder GTA San Andreas terlebih dahulu untuk memindai file.</div>';
    modList.innerHTML = '';
    return;
  }

  checklist.innerHTML = scan.files.map((f) => `
    <div class="check-item">
      <div><strong>${escapeHtml(f.name)}</strong> <span class="muted-sm">— ${escapeHtml(f.label)}</span></div>
      <span class="${f.exists ? 'badge-ok' : 'badge-miss'}">${f.exists ? `<i class="bi bi-check-circle-fill me-1"></i>${escapeHtml(f.sizeText || 'Ada')}` : '<i class="bi bi-x-circle-fill me-1"></i>Hilang'}</span>
    </div>
  `).join('');

  modList.innerHTML = (scan.modDirs || []).map((m) => {
    const statusText = m.exists
      ? (m.itemCount != null ? `Terpasang (${m.itemCount} item)` : 'Terpasang')
      : 'Belum ada';
    return `<div class="mod-chip ${m.exists ? 'ok' : ''}"><i class="bi ${m.exists ? 'bi-puzzle-fill' : 'bi-puzzle'} me-1"></i>${escapeHtml(m.name)}: ${escapeHtml(statusText)}</div>`;
  }).join('');
}

// ==================== SETTINGS VIEW ====================
function populateSettingsForm() {
  const c = state.config;
  $('set-nickname').value = c.nickname || '';
  $('set-launch-mode').value = c.launchMode || 'samp';
  $('set-custom-exe').value = c.customExe || 'samp.exe';
  $('set-custom-args').value = c.customArgs || '-c -n {name} -h {ip} -p {port}';
  $('custom-launch-fields').classList.toggle('hidden', (c.launchMode || 'samp') !== 'custom');
  $('set-show-chars').checked = c.showCharacterSelect !== false;
  $('set-auto-sync').checked = c.autoSyncUserdata !== false;
  $('set-auto-min').checked = (c.autoMinimizeOnGame ?? c.autoMinimize) !== false;
  $('set-audio-enabled').checked = c.audioEnabled !== false;
  const volPct = Math.round((c.audioVolume ?? 0.28) * 100);
  $('set-audio-vol').value = volPct;
  $('set-vol-label').textContent = `${volPct}%`;
  applyWallpaper(c.wallpaperUrl || c.wallpaper || '');
}

// ==================== CHARACTER SLOTS & NICKNAME ====================
function getSlots() {
  const c = state.config;
  if (Array.isArray(c.characterSlots) && c.characterSlots.length) return c.characterSlots;
  return [{ id: 'slot-1', name: c.nickname || 'Fans_Corleon', role: 'Utama / Sipil', active: true }];
}

function openNicknameModal() {
  const slots = getSlots();
  const box = $('modal-slots-list');
  box.innerHTML = slots.map((s, idx) => `
    <div class="slot-edit-row">
      <label class="slot-radio">
        <input type="radio" name="activeSlot" value="${idx}" ${s.active ? 'checked' : ''} />
        Slot ${idx + 1}
      </label>
      <input type="text" maxlength="24" class="text-input slot-name-inp" data-idx="${idx}" value="${escapeHtml(s.name)}" placeholder="Nama karakter (tanpa spasi)" />
      <input type="text" maxlength="24" class="text-input slot-role-inp" data-idx="${idx}" value="${escapeHtml(s.role)}" placeholder="Peran / Fraksi" />
    </div>
  `).join('');
  $('modal-nickname').classList.remove('hidden');
}

// ==================== AMBIENT AUDIO (West Coast G-Funk / GTA Vibes) ====================
// Opsional: isi '../../assets/bgm.mp3' jika ingin memakai file lagu MP3 sendiri.
const CUSTOM_BGM_URL = '';

const GTA_NOTE = {
  A1: 55.00, B1: 61.74,
  C2: 65.41, D2: 73.42, E2: 82.41, Fs2: 92.50, G2: 98.00, A2: 110.00, B2: 123.47,
  C3: 130.81, D3: 146.83, E3: 164.81, Fs3: 185.00, G3: 196.00, A3: 220.00, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, Fs4: 369.99, G4: 392.00,
  E5: 659.25, Fs5: 739.99, G5: 783.99, A5: 880.00, B5: 987.77, C6: 1046.50
};

function createNoiseBuffer(ctx) {
  const len = Math.floor(ctx.sampleRate * 0.5);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buf;
}

function setAudioBadge(isOn) {
  if ($('audio-icon')) {
    $('audio-icon').innerHTML = isOn
      ? '<i class="bi bi-volume-up-fill"></i>'
      : '<i class="bi bi-volume-mute-fill"></i>';
  }
  if ($('audio-label')) {
    $('audio-label').textContent = isOn ? 'Audio On' : 'Audio Off';
  }
}

function updateAmbientVolume(volFraction) {
  const clamped = Math.max(0, Math.min(1, Number(volFraction) || 0));
  if (state.audioNodes?.mediaEl) {
    state.audioNodes.mediaEl.volume = clamped * 0.7;
    return;
  }
  if (!state.audioCtx || !state.audioNodes?.gain) return;
  const target = clamped <= 0 ? 0 : clamped * 0.55;
  try {
    state.audioNodes.gain.gain.setTargetAtTime(target, state.audioCtx.currentTime, 0.08);
  } catch {}
}

function startGtaVibesSynth() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;

  const ctx = new AudioCtx();
  const masterGain = ctx.createGain();
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -14;
  compressor.knee.value = 18;
  compressor.ratio.value = 4;
  compressor.attack.value = 0.006;
  compressor.release.value = 0.16;

  const volFraction = Math.max(0, Math.min(1, state.config.audioVolume ?? 0.28));
  const targetVol = volFraction <= 0 ? 0 : volFraction * 0.55;
  if (targetVol > 0) {
    masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    masterGain.gain.exponentialRampToValueAtTime(targetVol, ctx.currentTime + 0.9);
  } else {
    masterGain.gain.setValueAtTime(0, ctx.currentTime);
  }

  // Delay gema halus ala Los Santos
  const delayNode = ctx.createDelay(1.0);
  delayNode.delayTime.value = (60 / 92) * 0.75;
  const delayFilter = ctx.createBiquadFilter();
  delayFilter.type = 'lowpass';
  delayFilter.frequency.value = 1850;
  const delayFb = ctx.createGain();
  delayFb.gain.value = 0.28;
  const delayWet = ctx.createGain();
  delayWet.gain.value = 0.28;

  delayNode.connect(delayFilter);
  delayFilter.connect(delayFb);
  delayFb.connect(delayNode);
  delayFilter.connect(delayWet);
  delayWet.connect(compressor);

  compressor.connect(masterGain);
  masterGain.connect(ctx.destination);

  const noiseBuf = createNoiseBuffer(ctx);

  // Monophonic G-Funk whistle lead dengan glide + vibrato
  const leadOsc = ctx.createOscillator();
  leadOsc.type = 'sine';
  leadOsc.frequency.setValueAtTime(GTA_NOTE.B5, ctx.currentTime);

  const leadLfo = ctx.createOscillator();
  leadLfo.type = 'sine';
  leadLfo.frequency.value = 5.6;
  const leadLfoGain = ctx.createGain();
  leadLfoGain.gain.value = 5.0;
  leadLfo.connect(leadLfoGain);
  leadLfoGain.connect(leadOsc.frequency);

  const leadFilter = ctx.createBiquadFilter();
  leadFilter.type = 'lowpass';
  leadFilter.frequency.value = 2200;

  const leadGain = ctx.createGain();
  leadGain.gain.setValueAtTime(0.0001, ctx.currentTime);

  leadOsc.connect(leadFilter);
  leadFilter.connect(leadGain);
  leadGain.connect(compressor);
  leadGain.connect(delayNode);

  leadOsc.start();
  leadLfo.start();

  const playKick = (t, vel = 1) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(44, t + 0.14);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.72 * vel, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    osc.connect(g);
    g.connect(compressor);
    osc.start(t);
    osc.stop(t + 0.35);
  };

  const playSnare = (t, vel = 1) => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1450, t);
    bp.Q.setValueAtTime(0.85, t);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.linearRampToValueAtTime(0.36 * vel, t + 0.005);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(compressor);
    src.start(t);
    src.stop(t + 0.18);

    const body = ctx.createOscillator();
    const bg = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(195, t);
    body.frequency.exponentialRampToValueAtTime(118, t + 0.075);
    bg.gain.setValueAtTime(0.0001, t);
    bg.gain.linearRampToValueAtTime(0.18 * vel, t + 0.004);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    body.connect(bg);
    bg.connect(compressor);
    body.start(t);
    body.stop(t + 0.1);
  };

  const playHat = (t, open = false, vel = 1) => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(open ? 5800 : 7200, t);
    const g = ctx.createGain();
    const dur = open ? 0.11 : 0.036;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.11 * vel, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(hp);
    hp.connect(g);
    g.connect(compressor);
    src.start(t);
    src.stop(t + dur + 0.02);
  };

  const playBass = (t, freq, durSec, vel = 1) => {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, t);

    const sub = ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(freq, t);

    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.Q.value = 3.2;
    flt.frequency.setValueAtTime(760, t);
    flt.frequency.exponentialRampToValueAtTime(220, t + Math.min(0.24, durSec * 0.75));

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.32 * vel, t + 0.012);
    g.gain.setValueAtTime(0.26 * vel, Math.max(t + 0.03, t + durSec - 0.06));
    g.gain.exponentialRampToValueAtTime(0.0001, t + durSec + 0.04);

    osc.connect(flt);
    sub.connect(flt);
    flt.connect(g);
    g.connect(compressor);
    osc.start(t);
    sub.start(t);
    osc.stop(t + durSec + 0.06);
    sub.stop(t + durSec + 0.06);
  };

  const playChord = (t, notes, durSec, vel = 1) => {
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(1450, t);
    flt.frequency.exponentialRampToValueAtTime(580, t + durSec);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.065 * vel, t + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, t + durSec + 0.12);

    flt.connect(g);
    g.connect(compressor);
    g.connect(delayNode);

    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, t);
      osc.detune.value = (idx - 1.5) * 3.5;
      osc.connect(flt);
      osc.start(t);
      osc.stop(t + durSec + 0.16);
    });
  };

  let lastLeadFreq = GTA_NOTE.B5;
  const playLead = (t, freq, durSec, vel = 1, slide = true) => {
    leadOsc.frequency.cancelScheduledValues(t);
    if (slide) {
      leadOsc.frequency.setValueAtTime(lastLeadFreq, t);
      leadOsc.frequency.exponentialRampToValueAtTime(freq, t + Math.min(0.085, durSec * 0.45));
    } else {
      leadOsc.frequency.setValueAtTime(freq, t);
    }
    lastLeadFreq = freq;

    const peak = 0.125 * vel;
    const sustainEnd = Math.max(t + 0.045, t + durSec - 0.075);
    const relEnd = Math.max(sustainEnd + 0.015, t + durSec - 0.015);
    leadGain.gain.cancelScheduledValues(t);
    leadGain.gain.setValueAtTime(0.0001, t);
    leadGain.gain.linearRampToValueAtTime(peak, t + 0.035);
    leadGain.gain.setValueAtTime(peak * 0.85, sustainEnd);
    leadGain.gain.exponentialRampToValueAtTime(0.0001, relEnd);
  };

  // Pola 4 bar (92 BPM, E minor West Coast bounce)
  const BPM = 92;
  const stepDur = 60 / BPM / 4;
  const SWING = 0.022;

  const CHORD_EM9 = [GTA_NOTE.E3, GTA_NOTE.G3, GTA_NOTE.B3, GTA_NOTE.D4, GTA_NOTE.Fs4];
  const CHORD_EM7 = [GTA_NOTE.E3, GTA_NOTE.G3, GTA_NOTE.B3, GTA_NOTE.D4];
  const CHORD_CMAJ9 = [GTA_NOTE.C3, GTA_NOTE.E3, GTA_NOTE.G3, GTA_NOTE.B3, GTA_NOTE.D4];
  const CHORD_AM7 = [GTA_NOTE.A2, GTA_NOTE.C3, GTA_NOTE.E3, GTA_NOTE.G3];
  const CHORD_BM7 = [GTA_NOTE.B2, GTA_NOTE.D3, GTA_NOTE.Fs3, GTA_NOTE.A3];

  const kicks = [
    new Set([0, 7, 10]),
    new Set([0, 10, 15]),
    new Set([0, 7, 10]),
    new Set([0, 6, 10, 14])
  ];

  const bassLines = [
    {
      0: [GTA_NOTE.E2, 3, 0.95], 3: [GTA_NOTE.E2, 1.5, 0.5], 6: [GTA_NOTE.G2, 1.5, 0.65],
      8: [GTA_NOTE.A2, 2, 0.8], 10: [GTA_NOTE.G2, 2.5, 0.72], 14: [GTA_NOTE.D2, 1.9, 0.68]
    },
    {
      0: [GTA_NOTE.E2, 3, 0.95], 6: [GTA_NOTE.E2, 1.5, 0.6], 8: [GTA_NOTE.B1, 2, 0.8],
      10: [GTA_NOTE.D2, 2, 0.72], 12: [GTA_NOTE.E2, 2, 0.7], 15: [GTA_NOTE.D2, 0.9, 0.52]
    },
    {
      0: [GTA_NOTE.C2, 3, 0.95], 3: [GTA_NOTE.G2, 1.5, 0.55], 6: [GTA_NOTE.C2, 1.5, 0.65],
      8: [GTA_NOTE.E2, 2, 0.78], 10: [GTA_NOTE.D2, 2.5, 0.72], 14: [GTA_NOTE.C2, 1.9, 0.68]
    },
    {
      0: [GTA_NOTE.A1, 3, 0.95], 3: [GTA_NOTE.E2, 1.5, 0.52], 6: [GTA_NOTE.A2, 1.5, 0.62],
      8: [GTA_NOTE.B1, 3, 0.88], 12: [GTA_NOTE.Fs2, 1.5, 0.62], 14: [GTA_NOTE.A2, 1.8, 0.68]
    }
  ];

  const chordHits = [
    { 0: [CHORD_EM9, 7, 1.0], 10: [CHORD_EM9, 4, 0.58] },
    { 0: [CHORD_EM7, 10, 0.9] },
    { 0: [CHORD_CMAJ9, 7, 1.0], 10: [CHORD_CMAJ9, 4, 0.58] },
    { 0: [CHORD_AM7, 6, 0.95], 8: [CHORD_BM7, 6, 0.95] }
  ];

  const leadLines = [
    {
      0: [GTA_NOTE.B5, 3, 0.95, false],
      3: [GTA_NOTE.A5, 1.5, 0.8, true],
      5: [GTA_NOTE.G5, 3, 0.9, true],
      10: [GTA_NOTE.E5, 4, 0.85, true]
    },
    {
      4: [GTA_NOTE.G5, 2, 0.75, false],
      6: [GTA_NOTE.A5, 2, 0.85, true],
      8: [GTA_NOTE.B5, 4, 0.95, true],
      13: [GTA_NOTE.A5, 2, 0.72, true]
    },
    {
      0: [GTA_NOTE.C6, 3, 0.95, false],
      3: [GTA_NOTE.B5, 1.5, 0.8, true],
      5: [GTA_NOTE.G5, 3.5, 0.9, true],
      10: [GTA_NOTE.A5, 4, 0.82, true]
    },
    {
      0: [GTA_NOTE.E5, 3, 0.82, false],
      4: [GTA_NOTE.Fs5, 2.5, 0.85, true],
      8: [GTA_NOTE.B5, 3.5, 0.92, true],
      12: [GTA_NOTE.A5, 2, 0.78, true],
      14: [GTA_NOTE.G5, 1.8, 0.74, true]
    }
  ];

  let stepIndex = 0;
  let nextNoteTime = ctx.currentTime + 0.06;

  const scheduleStep = (idx, baseTime) => {
    const bar = Math.floor(idx / 16) % 4;
    const step = idx % 16;
    const t = baseTime + (step % 2 === 1 ? SWING : 0);

    if (kicks[bar].has(step)) {
      playKick(t, step === 0 ? 1.0 : 0.8);
    }
    if (step === 4 || step === 12) {
      playSnare(t, step === 12 ? 1.0 : 0.92);
    } else if (bar === 3 && step === 15) {
      playSnare(t, 0.42);
    }

    if (step % 2 === 0) {
      const isOpen = (bar % 2 === 1) && (step === 10 || step === 14);
      const hatVel = step % 4 === 0 ? 0.95 : 0.58;
      playHat(t, isOpen, hatVel);
    } else if (step === 3 || step === 9) {
      playHat(t, false, 0.34);
    }

    const bass = bassLines[bar][step];
    if (bass) playBass(t, bass[0], bass[1] * stepDur, bass[2]);

    const chord = chordHits[bar][step];
    if (chord) playChord(t, chord[0], chord[1] * stepDur, chord[2]);

    const lead = leadLines[bar][step];
    if (lead) playLead(t, lead[0], lead[1] * stepDur, lead[2], lead[3]);
  };

  const timer = setInterval(() => {
    if (ctx.state !== 'running') {
      nextNoteTime = ctx.currentTime + 0.06;
      return;
    }
    if (nextNoteTime < ctx.currentTime - 0.15) {
      nextNoteTime = ctx.currentTime + 0.06;
    }
    while (nextNoteTime < ctx.currentTime + 0.14) {
      scheduleStep(stepIndex, nextNoteTime);
      nextNoteTime += stepDur;
      stepIndex = (stepIndex + 1) % 64;
    }
  }, 35);

  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  state.audioCtx = ctx;
  state.audioNodes = { oscs: [leadOsc, leadLfo], gain: masterGain, timer };
  state.audioPlaying = true;
  setAudioBadge(true);
}

function startAmbientAudio() {
  if (state.audioPlaying) {
    if (state.audioNodes?.mediaEl && state.audioNodes.mediaEl.paused) {
      state.audioNodes.mediaEl.play().catch(() => {});
    }
    if (state.audioCtx && state.audioCtx.state === 'suspended') {
      state.audioCtx.resume().catch(() => {});
    }
    return;
  }

  try {
    if (CUSTOM_BGM_URL) {
      const el = new Audio(CUSTOM_BGM_URL);
      el.loop = true;
      el.volume = Math.max(0, Math.min(1, state.config.audioVolume ?? 0.28)) * 0.7;
      el.onerror = () => {
        if (!state.audioPlaying || state.audioMutedByUser || state.audioNodes?.mediaEl !== el) return;
        state.audioNodes = null;
        state.audioPlaying = false;
        try { startGtaVibesSynth(); } catch {}
      };
      state.audioCtx = null;
      state.audioNodes = { mediaEl: el };
      state.audioPlaying = true;
      setAudioBadge(true);
      el.play().catch(() => {});
      return;
    }

    startGtaVibesSynth();
  } catch {}
}

function stopAmbientAudio() {
  if (!state.audioPlaying) return;
  try {
    if (state.audioNodes?.timer) {
      clearInterval(state.audioNodes.timer);
    }
    if (state.audioNodes?.mediaEl) {
      state.audioNodes.mediaEl.pause();
      state.audioNodes.mediaEl.currentTime = 0;
    }
    if (state.audioNodes?.oscs) {
      state.audioNodes.oscs.forEach((o) => { try { o.stop(); } catch {} });
    }
    if (state.audioCtx) {
      state.audioCtx.close().catch(() => {});
    }
  } catch {}
  state.audioCtx = null;
  state.audioNodes = null;
  state.audioPlaying = false;
  setAudioBadge(false);
}

// Pastikan AudioContext otomatis aktif setelah interaksi pertama bila diblokir autoplay
function unlockAudioOnFirstGesture() {
  const resume = () => {
    if (!state.audioPlaying || state.audioMutedByUser) return;
    if (state.audioNodes?.mediaEl && state.audioNodes.mediaEl.paused) {
      state.audioNodes.mediaEl.play().catch(() => {});
    }
    if (state.audioCtx && state.audioCtx.state === 'suspended') {
      state.audioCtx.resume().catch(() => {});
    }
  };
  document.addEventListener('pointerdown', resume, { passive: true });
  document.addEventListener('keydown', resume, { passive: true });
}

// ==================== CONNECT / CHARACTER SELECT / LOADING SCREEN ====================
function initiateConnectFlow(srv) {
  if (!srv) return;
  const q = state.liveMap[srvKey(srv)];
  const needsPass = (q && q.passworded) && !srv.password;

  const proceed = (pwd) => {
    state.pendingLaunch = {
      ip: srv.ip,
      port: srv.port,
      hostname: (q && q.online && q.hostname) ? q.hostname : (srv.hostname || `${srv.ip}:${srv.port}`),
      password: pwd || srv.password || ''
    };
    if (state.config.showCharacterSelect !== false) {
      openCharSelectOverlay();
    } else {
      startRealLoading(state.config.nickname || 'Player');
    }
  };

  const enter = (pwd) => {
    // hook antrian (features.js renderer) — menunggu kalau server penuh
    if (window.fanQueue) window.fanQueue(srv, () => proceed(pwd));
    else proceed(pwd);
  };

  if (needsPass) {
    $('pwd-server-label').textContent = `Server "${(q && q.hostname) || srv.ip}" memerlukan password.`;
    $('input-server-pwd').value = '';
    $('modal-password').classList.remove('hidden');
    $('input-server-pwd').focus();
    state.passwordCallback = enter;
  } else {
    enter(srv.password || '');
  }
}

function openCharSelectOverlay() {
  const pl = state.pendingLaunch;
  $('cs-server-name').textContent = pl.hostname;
  $('cs-server-ip').textContent = `${pl.ip}:${pl.port}`;
  applyServerImage('cs-server-name', state.serverImages[srvKey(pl)] || '');

  const slots = getSlots();
  let selectedIdx = slots.findIndex((s) => s.active && s.name);
  if (selectedIdx < 0) selectedIdx = 0;

  const renderSlots = () => {
    const box = $('cs-slots-container');
    box.innerHTML = '';
    slots.forEach((s, idx) => {
      const btn = document.createElement('button');
      btn.className = `cs-slot-btn ${idx === selectedIdx ? 'active' : ''}`;
      const isEmpty = !s.name || !s.name.trim();
      btn.innerHTML = `<div class="cs-slot-name">${isEmpty ? 'SLOT KOSONG' : escapeHtml(s.name)}</div><div class="cs-slot-sub">${isEmpty ? 'Klik tombol Nickname di atas untuk mengisi' : escapeHtml(s.role || 'Karakter RP')}</div>`;
      btn.onclick = () => {
        if (isEmpty) {
          $('overlay-charselect').classList.add('hidden');
          openNicknameModal();
          return;
        }
        selectedIdx = idx;
        renderSlots();
      };
      box.appendChild(btn);
    });
    const chosen = slots[selectedIdx] || { name: state.config.nickname, role: 'Utama' };
    $('cs-active-name').textContent = chosen.name || state.config.nickname;
    $('cs-active-role').textContent = chosen.role || 'Karakter RP';
  };

  renderSlots();
  $('overlay-charselect').classList.remove('hidden');

  $('btn-cs-play').onclick = async () => {
    const chosen = slots[selectedIdx];
    const nick = (chosen && chosen.name && chosen.name.trim()) ? chosen.name.trim() : state.config.nickname;
    const updatedSlots = slots.map((s, i) => ({ ...s, active: i === selectedIdx }));
    try {
      const saved = await window.fanAPI.saveConfig({ nickname: nick, characterSlots: updatedSlots });
      if (saved && saved.config) state.config = saved.config;
      if (nick && nick.length >= 3) window.fanAPI.saveNickname?.(nick).catch(() => {});
    } catch {}
    updateSummary();
    $('overlay-charselect').classList.add('hidden');
    startRealLoading(nick);
  };
}

function closeLoadingOverlay(opts = {}) {
  clearInterval(state.tipTimer);
  clearTimeout(state.autoCloseTimer);
  if (opts.stopAudio) {
    stopAmbientAudio();
  }
  $('overlay-loading').classList.add('hidden');
}

function returnHomeAfterLaunch() {
  state.launchCompleted = true;
  clearTimeout(state.autoCloseTimer);
  $('overlay-charselect').classList.add('hidden');
  closeLoadingOverlay({ stopAudio: true });
  switchTab('home');
}

async function startRealLoading(nickname) {
  const pl = state.pendingLaunch;
  if (!pl) return;

  state.launchCompleted = false;
  clearTimeout(state.autoCloseTimer);
  $('load-server-name').textContent = pl.hostname;
  $('load-server-meta').textContent = `${pl.ip}:${pl.port} • ${nickname}${state.config.safeMode ? ' • Mode Aman' : ''}`;
  applyServerImage('load-server-name', state.serverImages[srvKey(pl)] || '');
  $('load-title').textContent = 'Menyiapkan Koneksi...';
  $('load-detail').textContent = 'Menginisialisasi protokol peluncuran...';
  $('load-pct').textContent = '5%';
  $('load-bar').style.width = '5%';
  $('btn-load-close').classList.add('hidden');
  $('btn-load-cancel').classList.remove('hidden');
  $('overlay-loading').classList.remove('hidden');

  // Rotating RP tips
  let tipIdx = 0;
  $('load-tip-text').textContent = RP_TIPS[0];
  clearInterval(state.tipTimer);
  state.tipTimer = setInterval(() => {
    tipIdx = (tipIdx + 1) % RP_TIPS.length;
    $('load-tip-text').textContent = RP_TIPS[tipIdx];
  }, 6000);

  if (state.config.audioEnabled !== false && !state.audioMutedByUser) {
    startAmbientAudio();
  }

  let res;
  try {
    res = await window.fanAPI.launchGame({ ...pl, nickname, safeMode: Boolean(state.config.safeMode) });
  } catch (err) {
    res = { ok: false, error: (err && err.message) || 'Gagal menjalankan game.' };
  }

  if (res && res.history) {
    state.history = res.history;
    updateSummary();
  }

  if (res && res.ok) {
    $('btn-load-cancel').classList.add('hidden');
    $('btn-load-close').classList.remove('hidden');
    if (!state.launchCompleted) {
      state.autoCloseTimer = setTimeout(returnHomeAfterLaunch, 1800);
    }
  } else if (res && res.cancelled) {
    closeLoadingOverlay({ stopAudio: false });
  } else {
    $('btn-load-cancel').classList.add('hidden');
    $('btn-load-close').classList.remove('hidden');
    if (res && res.error) {
      $('load-title').textContent = 'Gagal Membuka Game';
      $('load-detail').textContent = res.error;
      toast(res.error, 'err');
    }
  }
}

// ==================== WIRE EVENTS ====================
function wireEvents() {
  // Window controls
  $('win-min').onclick = () => window.fanAPI.minimize();
  $('win-max').onclick = () => window.fanAPI.maximize();
  $('win-close').onclick = () => window.fanAPI.close();

  // Delegated external link / Discord buttons
  document.addEventListener('click', async (e) => {
    const trigger = e.target.closest(
      '[data-external], [data-external-url], #btn-discord, #btn-open-discord, a[href^="https://discord.gg/"]'
    );
    if (!trigger) return;
    e.preventDefault();
    const url =
      trigger.dataset.external ||
      trigger.dataset.externalUrl ||
      trigger.getAttribute('href') ||
      DISCORD_URL;
    if (!url || !window.fanAPI?.openExternal) return;
    try {
      const res = await window.fanAPI.openExternal(url);
      if (res && res.ok === false) {
        toast(res.error || 'Gagal membuka tautan.', 'err');
      }
    } catch {
      toast('Gagal membuka tautan.', 'err');
    }
  });

  // Auto-cek berita & forum terbaru saat jendela FanLauncher kembali aktif
  window.addEventListener('focus', () => {
    if ($('view-news')?.classList.contains('active')) {
      loadNews(false, { silent: true, force: true }).catch(() => {});
    }
    if ($('view-forum')?.classList.contains('active')) {
      fetchForumThreads({ silent: true }).catch(() => {});
    }
  });

  // Keyboard shortcuts untuk modal & overlay
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!$('modal-forum-new')?.classList.contains('hidden')) {
        $('modal-forum-new').classList.add('hidden');
      } else if (!$('modal-add-server').classList.contains('hidden')) {
        $('modal-add-server').classList.add('hidden');
      } else if (!$('modal-nickname').classList.contains('hidden')) {
        $('modal-nickname').classList.add('hidden');
      } else if (!$('modal-password').classList.contains('hidden')) {
        $('modal-password').classList.add('hidden');
        state.passwordCallback = null;
      } else if (!$('overlay-charselect').classList.contains('hidden')) {
        $('overlay-charselect').classList.add('hidden');
      }
    } else if (e.key === 'Enter') {
      if (!$('modal-add-server').classList.contains('hidden')) {
        e.preventDefault();
        $('btn-add-save').click();
      } else if (!$('modal-password').classList.contains('hidden')) {
        e.preventDefault();
        $('btn-pwd-confirm').click();
      }
    }
  });

  // Tabs
  document.querySelectorAll('[data-tab]').forEach((el) => {
    el.addEventListener('click', () => switchTab(el.dataset.tab));
  });
  document.querySelectorAll('[data-go-server-filter]').forEach((el) => {
    el.addEventListener('click', () => {
      state.srvTab = el.dataset.goServerFilter;
      document.querySelectorAll('[data-srv-tab]').forEach((b) => b.classList.toggle('active', b.dataset.srvTab === state.srvTab));
      switchTab('servers');
    });
  });

  // Home buttons
  $('btn-home-play').onclick = () => switchTab('servers');
  $('btn-home-add').onclick = () => {
    $('add-srv-addr').value = '';
    $('add-srv-name').value = '';
    $('add-srv-pass').value = '';
    $('modal-add-server').classList.remove('hidden');
    $('add-srv-addr').focus();
  };
  $('btn-home-refresh').onclick = refreshAllServers;
  $('btn-hero-connect').onclick = () => {
    const s = state.servers.find((x) => srvKey(x) === state.selectedKey) || state.servers[0];
    if (s) initiateConnectFlow(s);
  };
  $('btn-hero-inspect').onclick = () => switchTab('servers');

  $('tile-open-gta').onclick = async () => {
    try {
      if (state.config.gtaPath && state.scan && state.scan.canLaunchBasic) {
        await window.fanAPI.openFolder(state.config.gtaPath);
      } else {
        const res = await window.fanAPI.selectGtaFolder();
        if (res && !res.canceled) {
          const norm = normalizeScan(res);
          if (norm && norm.gtaPath) {
            state.config.gtaPath = norm.gtaPath;
            state.scan = norm;
            renderHome();
            renderFilesView();
            toast(
              norm.valid
                ? 'Folder GTA San Andreas siap digunakan!'
                : (norm.hasGtaExe && !norm.hasSampDll && state.pack?.available
                    ? 'Folder GTA polos terdeteksi. Buka tab File & Mod untuk memasang paket SA-MP.'
                    : 'Folder tersimpan. Periksa kelengkapan file di tab File & Mod.'),
              norm.valid ? 'ok' : 'info'
            );
          }
        }
      }
    } catch {
      toast('Gagal membuka atau memilih folder GTA.', 'err');
    }
  };

  // Userdata & Registry
  const handleImportUD = async () => {
    try {
      const res = await window.fanAPI.importUserdata();
      if (res && res.ok) {
        state.servers = applyPartnerServers(res.servers);
        state.userdata = { ...state.userdata, exists: true, count: res.count, filePath: res.filePath };
        toast(`Berhasil mengimpor ${res.count} server favorit dari SA-MP!`, 'ok');
        renderHome();
        renderServerTable();
        renderFilesView();
        refreshAllServers();
      } else {
        toast((res && res.error) || 'Gagal membaca USERDATA.DAT', 'err');
      }
    } catch {
      toast('Terjadi kesalahan saat membaca USERDATA.DAT.', 'err');
    }
  };
  const handleExportUD = async () => {
    try {
      const res = await window.fanAPI.exportUserdata();
      if (res && res.ok) toast(`Daftar (${res.count} server) disimpan ke SA-MP USERDATA.DAT (backup otomatis dibuat).`, 'ok');
      else toast((res && res.error) || 'Gagal menulis USERDATA.DAT', 'err');
    } catch {
      toast('Terjadi kesalahan saat menulis USERDATA.DAT.', 'err');
    }
  };
  $('btn-import-userdata').onclick = handleImportUD;
  $('btn-export-userdata').onclick = handleExportUD;
  $('btn-files-import-ud').onclick = handleImportUD;
  $('btn-files-export-ud').onclick = handleExportUD;

  const handleDetectReg = async () => {
    try {
      const res = await window.fanAPI.detectRegistry();
      if (!res) return;
      const reg = res.registry || res;
      const scan = res.scan ? normalizeScan(res.scan) : normalizeScan(res);
      state.registry = reg;
      state.scan = scan;
      if (reg.gtaPath) state.config.gtaPath = reg.gtaPath;
      renderHome();
      renderFilesView();
      toast(reg.gtaPath ? `Terdeteksi: ${reg.gtaPath}` : 'Instalasi GTA tidak ditemukan di Registry Windows.', reg.gtaPath ? 'ok' : 'info');
    } catch {
      toast('Gagal memindai Registry Windows.', 'err');
    }
  };
  $('btn-detect-registry').onclick = handleDetectReg;
  $('btn-files-detect').onclick = handleDetectReg;

  // Servers view
  document.querySelectorAll('[data-srv-tab]').forEach((b) => {
    b.onclick = () => {
      state.srvTab = b.dataset.srvTab;
      document.querySelectorAll('[data-srv-tab]').forEach((x) => x.classList.toggle('active', x === b));
      renderServerTable();
    };
  });
  ['srv-search', 'flt-not-empty', 'flt-not-full', 'flt-no-pass'].forEach((id) => {
    $(id).addEventListener('input', renderServerTable);
    $(id).addEventListener('change', renderServerTable);
  });
  $('btn-srv-add').onclick = $('btn-home-add').onclick;
  $('btn-srv-refresh').onclick = refreshAllServers;

  // News view
  document.querySelectorAll('[data-news-filter]').forEach((b) => {
    b.onclick = () => {
      state.newsFilter = b.dataset.newsFilter;
      document.querySelectorAll('[data-news-filter]').forEach((x) => x.classList.toggle('active', x === b));
      renderNewsView();
    };
  });
  if ($('news-search')) {
    $('news-search').addEventListener('input', renderNewsView);
  }
  if ($('btn-news-refresh')) {
    $('btn-news-refresh').onclick = () => loadNews(true);
  }

  // Forum view (Firebase Realtime Database)
  document.querySelectorAll('#forum-tabs .seg-btn').forEach((b) => {
    b.onclick = () => {
      state.forumFilter = b.dataset.cat;
      document.querySelectorAll('#forum-tabs .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
      renderForumList();
    };
  });
  if ($('forum-search')) {
    $('forum-search').addEventListener('input', renderForumList);
  }
  if ($('btn-forum-refresh')) {
    $('btn-forum-refresh').onclick = () => fetchForumThreads({ silent: false, showToast: true });
  }
  if ($('btn-forum-new')) {
    $('btn-forum-new').onclick = () => {
      $('forum-new-title').value = '';
      $('forum-new-body').value = '';
      $('modal-forum-new')?.classList.remove('hidden');
      $('forum-new-title')?.focus();
    };
  }
  if ($('btn-forum-cancel')) {
    $('btn-forum-cancel').onclick = () => $('modal-forum-new')?.classList.add('hidden');
  }
  if ($('btn-forum-submit')) {
    $('btn-forum-submit').onclick = async () => {
      const submitBtn = $('btn-forum-submit');
      const cat = $('forum-new-cat')?.value || 'umum';
      const title = ($('forum-new-title')?.value || '').trim();
      const body = ($('forum-new-body')?.value || '').trim();
      if (!title || !body) {
        return toast('Judul dan penjelasan topik wajib diisi.', 'err');
      }

      const id = `f-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const newThread = {
        id,
        category: cat,
        title,
        author: getForumAuthorName(),
        date: new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }),
        createdAt: Date.now(),
        likes: 0,
        body
      };

      if (submitBtn) submitBtn.disabled = true;
      try {
        const res = await fetch(`${FIREBASE_DB_URL}/forum/${encodeURIComponent(id)}.json`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(newThread)
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        state.forumOwnedIds.push(id);
        saveForumLocalIds(FORUM_OWNED_KEY, state.forumOwnedIds);
        state.forumThreads.unshift({ ...newThread, replies: [] });
        state.forumSelectedId = id;
        $('modal-forum-new')?.classList.add('hidden');
        renderForumList();
        renderForumDetail();
        toast('Topik baru berhasil diposting ke forum online!', 'ok');
      } catch {
        toast('Gagal memposting topik ke Firebase.', 'err');
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    };
  }

  $('btn-insp-connect').onclick = () => {
    const pool = state.srvTab === 'history' ? state.history : state.servers;
    const srv = pool.find((s) => srvKey(s) === state.selectedKey);
    if (srv) initiateConnectFlow(srv);
  };
  $('btn-insp-query').onclick = () => {
    const pool = state.srvTab === 'history' ? state.history : state.servers;
    const srv = pool.find((s) => srvKey(s) === state.selectedKey);
    if (srv) querySingleServer(srv, true);
  };
  $('btn-insp-delete').onclick = async () => {
    const srv = state.servers.find((s) => srvKey(s) === state.selectedKey);
    if (!srv) {
      toast('Hanya server di daftar Favorit yang dapat dihapus.', 'info');
      return;
    }
    try {
      const res = await window.fanAPI.removeServer(srv.ip, srv.port);
      if (res && Array.isArray(res.servers)) {
        state.servers = applyPartnerServers(res.servers);
        state.selectedKey = state.servers.length ? srvKey(state.servers[0]) : null;
        renderServerTable();
        renderHome();
        toast('Server dihapus dari Favorit.', 'info');
      }
    } catch {
      toast('Gagal menghapus server.', 'err');
    }
  };

  // Add server modal
  $('btn-add-cancel').onclick = () => $('modal-add-server').classList.add('hidden');
  $('btn-add-save').onclick = async () => {
    const raw = ($('add-srv-addr').value || '')
      .trim()
      .replace(/^samp:\/\//i, '')
      .split('/')[0]
      .trim();
    const parts = raw.split(':');
    const ip = (parts[0] || '').trim();
    const parsedPort = parts[1] !== undefined && parts[1] !== '' ? Number(parts[1]) : 7777;
    if (!ip) return toast('Masukkan alamat IP:Port terlebih dahulu.', 'err');
    if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
      return toast('Port harus berupa angka antara 1 dan 65535.', 'err');
    }

    try {
      const res = await window.fanAPI.addServer({
        ip,
        port: parsedPort,
        hostname: ($('add-srv-name').value || '').trim(),
        password: $('add-srv-pass').value || ''
      });
      if (res && res.ok) {
        state.servers = applyPartnerServers(res.servers);
        state.selectedKey = srvKey({ ip, port: parsedPort });
        $('modal-add-server').classList.add('hidden');
        renderHome();
        renderServerTable();
        querySingleServer({ ip, port: parsedPort }, true);
        toast(`Server ${ip}:${parsedPort} ditambahkan.`, 'ok');
      } else {
        toast((res && res.error) || 'Gagal menambah server.', 'err');
      }
    } catch {
      toast('Gagal menambahkan server.', 'err');
    }
  };

  // Nickname modal
  $('btn-nick-pill').onclick = openNicknameModal;
  $('btn-nick-cancel').onclick = () => $('modal-nickname').classList.add('hidden');
  $('btn-nick-save').onclick = async () => {
    const checked = document.querySelector('input[name="activeSlot"]:checked');
    const activeIdx = checked ? Number(checked.value) : 0;
    const updatedSlots = [];
    document.querySelectorAll('.slot-name-inp').forEach((inp, idx) => {
      const roleInp = document.querySelector(`.slot-role-inp[data-idx="${idx}"]`);
      const cleanName = inp.value.trim().replace(/\s+/g, '_').slice(0, 24);
      updatedSlots.push({
        id: `slot-${idx + 1}`,
        name: cleanName,
        role: (roleInp && roleInp.value.trim()) || (cleanName ? 'Karakter RP' : 'Slot Kosong'),
        active: idx === activeIdx
      });
    });
    const activeName = updatedSlots[activeIdx]?.name || '';
    if (activeName.length < 3) return toast('Nickname slot aktif minimal 3 karakter.', 'err');

    try {
      const res = await window.fanAPI.saveConfig({ nickname: activeName, characterSlots: updatedSlots });
      if (res && res.config) state.config = res.config;
      window.fanAPI.saveNickname?.(activeName).catch(() => {});
      $('modal-nickname').classList.add('hidden');
      updateSummary();
      populateSettingsForm();
      renderForumView();
      toast(`Nickname aktif diubah ke "${state.config.nickname}".`, 'ok');
    } catch {
      toast('Gagal menyimpan nickname.', 'err');
    }
  };

  // Password modal
  $('btn-pwd-cancel').onclick = () => {
    $('modal-password').classList.add('hidden');
    state.passwordCallback = null;
  };
  $('btn-pwd-confirm').onclick = () => {
    const pwd = $('input-server-pwd').value;
    $('modal-password').classList.add('hidden');
    if (state.passwordCallback) {
      const fn = state.passwordCallback;
      state.passwordCallback = null;
      fn(pwd);
    }
  };

  // Character select & Loading screen
  $('btn-cs-back').onclick = () => $('overlay-charselect').classList.add('hidden');
  $('btn-load-cancel').onclick = async () => {
    try { await window.fanAPI.cancelLaunch(); } catch {}
    closeLoadingOverlay({ stopAudio: false });
  };
  $('btn-load-close').onclick = () => {
    closeLoadingOverlay({ stopAudio: false });
    switchTab('home');
  };
  $('btn-audio-toggle').onclick = () => {
    if (state.audioPlaying) {
      state.audioMutedByUser = true;
      stopAmbientAudio();
    } else {
      state.audioMutedByUser = false;
      startAmbientAudio();
    }
  };

  // Files view & Bundled Pack Installer
  $('btn-files-browse').onclick = async () => {
    try {
      const res = await window.fanAPI.selectGtaFolder();
      if (res && !res.canceled) {
        const norm = normalizeScan(res);
        if (norm && norm.gtaPath) {
          state.config.gtaPath = norm.gtaPath;
          state.scan = norm;
          renderFilesView();
          renderHome();
          if (norm.hasGtaExe && !norm.hasSampDll && state.pack?.available) {
            toast('Folder GTA polos terdeteksi. Klik "Pasang Paket" untuk memasang SA-MP, Voice Chat & Mod.', 'info');
          } else {
            toast('Folder GTA San Andreas diperbarui.', 'ok');
          }
        }
      }
    } catch {
      toast('Gagal memilih folder GTA.', 'err');
    }
  };
  $('btn-open-gta-folder').onclick = () => {
    if (!state.config.gtaPath) return toast('Pilih folder GTA San Andreas terlebih dahulu.', 'err');
    window.fanAPI.openFolder(state.config.gtaPath);
  };
  $('btn-rescan-gta').onclick = async () => {
    if (!state.config.gtaPath) return toast('Pilih folder GTA San Andreas terlebih dahulu.', 'err');
    try {
      const res = await window.fanAPI.scanGta(state.config.gtaPath);
      state.scan = normalizeScan(res);
      renderFilesView();
      renderHome();
      toast('Pemindaian file selesai.', 'info');
    } catch {
      toast('Gagal memindai folder GTA.', 'err');
    }
  };

  const btnInstallPack = $('btn-install-pack');
  if (btnInstallPack) {
    btnInstallPack.onclick = handleInstallPack;
  }

  // Ten Roleplay (TenRP) pack buttons (terpisah di folder Tenpack/)
  if ($('btn-tenrp-check')) {
    $('btn-tenrp-check').onclick = checkTenrpFiles;
  }
  if ($('btn-tenrp-install')) {
    $('btn-tenrp-install').onclick = handleInstallTenrp;
  }

  $('btn-start-dl').onclick = async () => {
    const url = ($('input-modpack-url').value || '').trim();
    if (!url) return toast('Masukkan URL unduhan (.zip) terlebih dahulu.', 'err');
    if (!state.config.gtaPath) return toast('Pilih folder tujuan GTA San Andreas terlebih dahulu.', 'err');
    try {
      await window.fanAPI.saveConfig({ modpackUrl: url });
      $('dl-progress-box').classList.remove('hidden');
      $('dl-stage-text').textContent = 'Menyiapkan unduhan...';
      $('dl-pct').textContent = '0%';
      $('dl-bar').style.width = '0%';
      $('dl-meta').textContent = '';
      $('btn-start-dl').disabled = true;
      $('btn-cancel-dl').classList.remove('hidden');

      const res = await window.fanAPI.startDownload({
        url,
        targetDir: state.config.gtaPath,
        extract: $('chk-auto-extract').checked
      });

      if (res && res.ok) {
        toast('Unduhan & pemasangan selesai!', 'ok');
        const scan = await window.fanAPI.scanGta(state.config.gtaPath);
        state.scan = normalizeScan(scan);
        renderFilesView();
      } else if (res && res.cancelled) {
        $('dl-stage-text').textContent = 'Unduhan dibatalkan.';
        toast('Unduhan dibatalkan.', 'info');
      } else {
        $('dl-stage-text').textContent = 'Unduhan gagal.';
        toast((res && res.error) || 'Unduhan gagal.', 'err');
      }
    } catch {
      $('dl-stage-text').textContent = 'Unduhan gagal.';
      toast('Terjadi kesalahan saat mengunduh paket.', 'err');
    } finally {
      $('btn-start-dl').disabled = false;
      $('btn-cancel-dl').classList.add('hidden');
    }
  };
  $('btn-cancel-dl').onclick = () => window.fanAPI.cancelDownload();

  // Settings view
  $('set-launch-mode').onchange = (e) => {
    $('custom-launch-fields').classList.toggle('hidden', e.target.value !== 'custom');
  };
  $('set-audio-vol').oninput = (e) => {
    const pct = Number(e.target.value);
    $('set-vol-label').textContent = `${pct}%`;
    updateAmbientVolume(pct / 100);
  };
  $('btn-pick-wp').onclick = async () => {
    try {
      const res = await window.fanAPI.selectWallpaper();
      const wpUrl = res && (res.wallpaperUrl || res.wallpaper || res.url);
      if (res && !res.canceled && wpUrl) {
        state.config.wallpaperPath = res.wallpaperPath || res.path || '';
        state.config.wallpaperUrl = wpUrl;
        state.config.wallpaper = wpUrl;
        applyWallpaper(wpUrl);
        toast('Wallpaper berhasil diperbarui.', 'ok');
      }
    } catch {
      toast('Gagal mengganti wallpaper.', 'err');
    }
  };
  $('btn-reset-wp').onclick = async () => {
    try {
      const res = await window.fanAPI.resetWallpaper();
      const defUrl = (res && (res.wallpaperUrl || res.wallpaper || res.defaultWallpaper)) || '';
      state.config.wallpaperPath = '';
      state.config.wallpaperUrl = defUrl;
      state.config.wallpaper = '';
      applyWallpaper(defUrl);
      toast('Wallpaper dikembalikan ke Grove Street Families.', 'info');
    } catch {
      toast('Gagal mereset wallpaper.', 'err');
    }
  };
  $('btn-save-settings').onclick = async () => {
    const cleanNick = $('set-nickname').value.trim().replace(/\s+/g, '_').slice(0, 24);
    if (cleanNick.length > 0 && cleanNick.length < 3) {
      return toast('Nickname minimal 3 karakter (atau kosongkan).', 'err');
    }

    const patch = {
      nickname: cleanNick || state.config.nickname || 'Player',
      launchMode: $('set-launch-mode').value,
      customExe: $('set-custom-exe').value.trim() || 'samp.exe',
      customArgs: $('set-custom-args').value.trim() || '-c -n {name} -h {ip} -p {port}',
      showCharacterSelect: $('set-show-chars').checked,
      autoSyncUserdata: $('set-auto-sync').checked,
      autoMinimizeOnGame: $('set-auto-min').checked,
      autoMinimize: $('set-auto-min').checked,
      audioEnabled: $('set-audio-enabled').checked,
      audioVolume: Number($('set-audio-vol').value) / 100
    };

    if (Array.isArray(state.config.characterSlots) && state.config.characterSlots.length) {
      const activeIdx = Math.max(0, state.config.characterSlots.findIndex((s) => s.active));
      patch.characterSlots = state.config.characterSlots.map((s, i) =>
        i === activeIdx ? { ...s, name: patch.nickname, active: true } : s
      );
    }

    try {
      const res = await window.fanAPI.saveConfig(patch);
      if (res && res.config) state.config = res.config;
      if (res && res.scan) state.scan = normalizeScan(res.scan);
      if (patch.nickname.length >= 3) window.fanAPI.saveNickname?.(patch.nickname).catch(() => {});

      $('set-nickname').value = state.config.nickname || patch.nickname;

      if (patch.audioEnabled) {
        state.audioMutedByUser = false;
        if (!state.audioPlaying) startAmbientAudio();
        else updateAmbientVolume(patch.audioVolume);
      } else {
        state.audioMutedByUser = true;
        stopAmbientAudio();
      }

      updateSummary();
      renderHome();
      renderForumView();
      toast('Pengaturan disimpan & disinkronkan!', 'ok');
    } catch {
      toast('Gagal menyimpan pengaturan.', 'err');
    }
  };

  // Real-time IPC push listeners
  window.fanAPI.onLaunchStatus?.((data) => {
    if (!data) return;
    $('load-title').textContent = data.title || 'Memproses...';
    $('load-detail').textContent = data.detail || '';
    const pct = Math.max(0, Math.min(100, Number(data.percent) || 0));
    $('load-pct').textContent = `${pct}%`;
    $('load-bar').style.width = `${pct}%`;
    if (data.serverInfo && data.serverInfo.online && data.serverInfo.ip && data.serverInfo.port) {
      const k = srvKey(data.serverInfo);
      state.liveMap[k] = data.serverInfo;
    }
  });

  window.fanAPI.onLaunchComplete?.(() => {
    returnHomeAfterLaunch();
  });

  window.fanAPI.onGtaExited?.(() => {
    returnHomeAfterLaunch();
    if (state.config.audioEnabled !== false && !state.audioMutedByUser) {
      startAmbientAudio();
    }
  });

  window.fanAPI.onServerImageUpdated?.((imgRes) => {
    if (!imgRes || !imgRes.ok || !isSafeImageUrl(imgRes.imageUrl) || !imgRes.ip || !imgRes.port) return;
    state.serverImages[srvKey(imgRes)] = imgRes.imageUrl;
    refreshVisibleServerImages();
  });

  window.fanAPI.onInstallPackProgress?.((p) => {
    if (!p) return;
    const pct = Math.max(0, Math.min(100, Number(p.percent) || 0));
    const filesText = p.totalFiles ? `${p.copiedFiles ?? 0} / ${p.totalFiles} file` : '';
    const bytesText = p.totalBytes ? `${formatBytes(p.copiedBytes)} / ${formatBytes(p.totalBytes)}` : '';
    const metaText = [filesText, bytesText].filter(Boolean).join(' • ');

    const box = $('pack-progress-box');
    const stageEl = $('pack-stage-text');
    const pctEl = $('pack-pct');
    const barEl = $('pack-bar');
    const metaEl = $('pack-meta');

    if (box) box.classList.remove('hidden');
    if (stageEl) stageEl.textContent = p.message || 'Memasang paket...';
    if (pctEl) pctEl.textContent = `${Math.round(pct)}%`;
    if (barEl) barEl.style.width = `${pct}%`;
    if (metaEl) metaEl.textContent = metaText;
  });

  window.fanAPI.onInstallTenrpProgress?.((p) => {
    if (!p) return;
    const pct = Math.max(0, Math.min(100, Number(p.percent) || 0));
    const filesText = p.totalFiles ? `${p.copiedFiles ?? 0} / ${p.totalFiles} file` : '';
    const bytesText = p.totalBytes ? `${formatBytes(p.copiedBytes)} / ${formatBytes(p.totalBytes)}` : '';
    const metaText = [filesText, bytesText].filter(Boolean).join(' • ');

    const tBox = $('tenrp-progress-box');
    const tStage = $('tenrp-stage-text');
    const tPct = $('tenrp-pct');
    const tBar = $('tenrp-bar');
    const tMeta = $('tenrp-meta');

    if (tBox) tBox.classList.remove('hidden');
    if (tStage) tStage.textContent = p.message || 'Menyalin file TenRP...';
    if (tPct) tPct.textContent = `${Math.round(pct)}%`;
    if (tBar) tBar.style.width = `${pct}%`;
    if (tMeta) tMeta.textContent = metaText;
  });

  window.fanAPI.onDownloadProgress?.((p) => {
    if (!p) return;
    const stageEl = $('dl-stage-text');
    const pctEl = $('dl-pct');
    const barEl = $('dl-bar');
    const metaEl = $('dl-meta');

    if (p.stage === 'downloading') {
      if (stageEl) stageEl.textContent = 'Mengunduh paket...';
      if (pctEl) pctEl.textContent = `${Math.round(p.percent || 0)}%`;
      if (barEl) barEl.style.width = `${p.percent || 0}%`;
      const speed = p.speedBps ? `${formatBytes(p.speedBps)}/s` : 'menghitung...';
      const eta = p.etaSeconds != null ? ` • ETA ${p.etaSeconds}s` : '';
      if (metaEl) metaEl.textContent = `${formatBytes(p.downloadedBytes)} / ${p.totalBytes ? formatBytes(p.totalBytes) : '?'}${eta} • ${speed}`;
    } else if (p.stage === 'extracting') {
      if (stageEl) stageEl.textContent = p.message || 'Mengekstrak arsip...';
      if (pctEl) pctEl.textContent = '100%';
      if (barEl) barEl.style.width = '100%';
    } else if (stageEl) {
      stageEl.textContent = p.message || p.stage;
    }
  });
}

// ==================== BOOTSTRAP ====================
async function init() {
  wireEvents();
  unlockAudioOnFirstGesture();

  state.forumLikedIds = loadForumLocalIds(FORUM_LIKED_KEY);
  state.forumOwnedIds = loadForumLocalIds(FORUM_OWNED_KEY);

  try {
    const data = await window.fanAPI.getBootstrap();
    state.version = data.version || data.appVersion || '1.0.8';
    state.config = data.config || {};
    // alamat partner terbaru dari GitHub menggantikan daftar bawaan
    (data.partners || []).forEach((p) => {
      const i = PARTNER_SERVERS.findIndex((x) => x.partnerId === p.partnerId);
      const next = p.autoIp && i >= 0 ? { ...PARTNER_SERVERS[i], discord: p.discord } : p;
      if (i >= 0) PARTNER_SERVERS[i] = next;
      else PARTNER_SERVERS.push(next);
    });
    state.servers = applyPartnerServers(data.servers || []);
    state.history = data.history || [];
    state.registry = data.registry || null;
    state.serverImages = data.serverImages || {};
    state.userdata = data.userdata || (
      data.userdataPath || data.userdataExists != null
        ? {
            exists: Boolean(data.userdataExists),
            filePath: data.userdataPath || '',
            count: state.servers.length
          }
        : null
    );
    state.scan = normalizeScan(data.scan);
    state.pack = data.pack || null;
    state.tenrpPack = data.tenrpPack || null;

    if (!state.pack && window.fanAPI?.getPackInfo) {
      try {
        state.pack = await window.fanAPI.getPackInfo();
      } catch {}
    }

    if (!state.tenrpPack && window.fanAPI?.getTenrpPackInfo) {
      try {
        state.tenrpPack = await window.fanAPI.getTenrpPackInfo();
      } catch {}
    }

    applyWallpaper(
      state.config.wallpaperUrl ||
      state.config.wallpaper ||
      data.wallpaperUrl ||
      data.wallpaper ||
      ''
    );
    renderHome();
    renderFilesView();
    populateSettingsForm();
    renderNewsView();
    renderForumView();
    fetchForumThreads({ silent: false }).catch(() => {});
    startForumAutoRefresh(10000);
    loadNews(false).catch(() => {});
    startNewsAutoRefresh(60000);

    // Langsung nyalakan audio ambient otomatis saat launcher dibuka
    if (state.config.audioEnabled !== false) {
      startAmbientAudio();
    }

    // Auto query servers silently on launch so live player count & ping pop in immediately
    if (state.servers.length > 0) {
      refreshAllServers().catch(() => {});
    }
  } catch (err) {
    toast('Gagal memuat data awal launcher.', 'err');
  }
}

init();