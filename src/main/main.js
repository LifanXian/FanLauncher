const { app, BrowserWindow, ipcMain, dialog, shell, nativeImage } = require('electron');
const { autoUpdater } = require('electron-updater');
const { execFile } = require('child_process');
const fs = require('fs');
const http = require('http');
const https = require('https');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const {
  sanitizeNickname,
  detectSampRegistry,
  writePlayerName,
  writeGtaExePath,
} = require('./samp-registry');
const { launchSequence, cancelLaunchSequence, findInjectorExe } = require('./game-launcher');
const { queryServer } = require('./samp-query');
const { syncClient, cancelSync } = require('./client-sync');
require('./modmanager')(
  ipcMain,
  async () => loadStore().gtaPath || (await detectSampRegistry()).gtaPath,
  () => isGtaRunningWin(),
  path.join(app.getPath('userData'), 'mod-profiles.json')
);
require('./fanpack')(
  ipcMain,
  async () => loadStore().gtaPath || (await detectSampRegistry()).gtaPath,
  () => isGtaRunningWin()
);
require('./gallery')(ipcMain, app);
const content = require('./content')(ipcMain, app);
const online = require('./online')(ipcMain, { readJson: content.readJson, loadStore: () => loadStore() });
const tools = require('./tools')(ipcMain, {
  app,
  shell,
  getGtaPath: async () => loadStore().gtaPath || (await detectSampRegistry()).gtaPath,
  isGtaRunning: () => isGtaRunningWin(),
});
const features = require('./features')(ipcMain, {
  app,
  dialog,
  loadStore: () => loadStore(),
  saveStore: (patch) => saveStore(patch),
  getGtaPath: async () => loadStore().gtaPath || (await detectSampRegistry()).gtaPath,
  isGtaRunning: () => isGtaRunningWin(),
  checkFiles: () => tools.run(false),
});
let clientSyncBusy = false;

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const DEFAULT_SERVERS_PATH = path.join(__dirname, '..', '..', 'data', 'default-servers.json');
const LOCAL_NEWS_PATH = path.join(__dirname, '..', '..', 'data', 'news.json');
const NEWS_FEED_URL = 'https://raw.githubusercontent.com/LifanXian/FanLauncher/main/data/news.json';
const NEWS_CACHE_TTL_MS = 5 * 60 * 1000;
const SPLASH_MIN_MS = 2600;

// Daftar server partnership (ipSourceUrl HANYA dibaca oleh main process & tidak dikirim ke UI)
const PARTNER_SERVERS = [
  {
    partnerId: 'tenrp',
    partner: true,
    partnerBadge: 'PARTNER',
    hostname: 'TenRoleplay',
    ipSourceUrl: 'https://tenrp.id/gamedata/ipserver.txt',
    defaultPort: 7777,
    // Isi dengan URL foto banner/server TenRP (bisa juga dikosongkan untuk fallback otomatis dari weburl)
    bannerUrl: '',
    imageUrl: '',
  },
];

let mainWindow = null;
let splashWindow = null;
let mainWindowShown = false;
let gtaWatchDelayTimer = null;
let gtaWatchTimer = null;
let gtaCheckInFlight = false;
let launchCompleteTimer = null;

// State downloader modpack & bundled pack installer
let activeDownloadReq = null;
let activeDownloadStream = null;
let activeDownloadZip = null;
let downloadCancelled = false;
let packInstallInFlight = false;
let tenrpPackInstallInFlight = false;
let updaterInitialized = false;

// Cache foto server dari weburl & cache berita
const serverImageCache = new Map();
const IMAGE_CACHE_TTL_MS = 10 * 60 * 1000;
let newsCache = { at: 0, data: null };

function srvKey(s = {}) {
  return `${String(s.ip || '').trim().toLowerCase()}:${Number(s.port) || 7777}`;
}

function getStorePath() {
  return path.join(app.getPath('userData'), 'fanlauncher-config.json');
}

function getDefaultWallpaperUrl() {
  const p = path.join(__dirname, '..', '..', 'assets', 'wallpaper.png');
  return fs.existsSync(p) ? pathToFileURL(p).href : '';
}

function execFileAsync(cmd, args, options = {}) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { windowsHide: true, ...options }, (err, stdout, stderr) => {
      if (err) {
        err.stdout = stdout;
        err.stderr = stderr;
        reject(err);
      } else {
        resolve({ stdout: String(stdout || ''), stderr: String(stderr || '') });
      }
    });
  });
}

function expandEnvVars(str) {
  return String(str || '').replace(/%([^%]+)%/g, (_, name) => process.env[name] || `%${name}%`);
}

async function queryRegValue(regKey, valueName) {
  if (process.platform !== 'win32') return '';
  try {
    const { stdout } = await execFileAsync('reg', ['query', regKey, '/v', valueName], { timeout: 3000 });
    const re = new RegExp(`^\\s*${valueName}\\s+REG_\\w+\\s+(.+)$`, 'im');
    const match = stdout.match(re);
    return match ? match[1].trim() : '';
  } catch {
    return '';
  }
}

async function getDocumentCandidates() {
  const candidates = [];

  if (process.platform === 'win32') {
    const personal = await queryRegValue(
      'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders',
      'Personal'
    );
    if (personal) candidates.push(expandEnvVars(personal));
  }

  try {
    candidates.push(app.getPath('documents'));
  } catch {}

  const home = app.getPath('home') || os.homedir();
  candidates.push(
    path.join(home, 'OneDrive', 'Dokumen'),
    path.join(home, 'OneDrive', 'Documents'),
    path.join(home, 'Documents'),
    path.join(home, 'Dokumen')
  );

  return [...new Set(candidates.filter(Boolean))];
}

async function findExistingUserdataPath() {
  const docsList = await getDocumentCandidates();
  for (const docs of docsList) {
    const fp = path.join(docs, 'GTA San Andreas User Files', 'SAMP', 'USERDATA.DAT');
    if (fs.existsSync(fp)) return fp;
  }
  return '';
}

async function resolveUserdataPath() {
  const existing = await findExistingUserdataPath();
  if (existing) return existing;
  const docsList = await getDocumentCandidates();
  const base = docsList[0] || app.getPath('home') || os.homedir();
  return path.join(base, 'GTA San Andreas User Files', 'SAMP', 'USERDATA.DAT');
}

// ==================== AUTO-UPDATER (GitHub Releases) ====================
let lastUpdate = null;

function pushUpdate(data) {
  // 'checking' / 'error' tidak boleh menimpa update yang sudah selesai diunduh
  if (lastUpdate?.status === 'downloaded' && data.status !== 'downloaded') return;
  lastUpdate = { ...(lastUpdate?.version ? { version: lastUpdate.version } : {}), ...data };
  sendToWindow('update-status', lastUpdate);
}

function setupAutoUpdater() {
  if (updaterInitialized) return;
  updaterInitialized = true;

  if (!app.isPackaged) {
    return;
  }

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => {
    pushUpdate({ status: 'checking', message: 'Memeriksa pembaruan launcher...' });
  });

  autoUpdater.on('update-available', (info) => {
    pushUpdate({
      status: 'available',
      version: info?.version || '',
      message: `Update v${info?.version || ''} ditemukan, sedang mengunduh...`,
    });
  });

  autoUpdater.on('update-not-available', () => {
    pushUpdate({
      status: 'up-to-date',
      version: app.getVersion(),
      message: 'FanLauncher sudah menggunakan versi terbaru.',
    });
  });

  autoUpdater.on('download-progress', (progress) => {
    pushUpdate({
      status: 'downloading',
      percent: Math.round(progress?.percent || 0),
      bytesPerSecond: progress?.bytesPerSecond || 0,
      transferred: progress?.transferred || 0,
      total: progress?.total || 0,
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    const nextVer = info?.version || 'terbaru';
    pushUpdate({
      status: 'downloaded',
      version: nextVer,
      message: `Update v${nextVer} siap dipasang.`,
    });
  });

  autoUpdater.on('error', (err) => {
    pushUpdate({
      status: 'error',
      message: err?.message || 'Gagal memeriksa update.',
    });
  });

  // Cek update otomatis 3 detik setelah launcher terbuka
  setTimeout(() => {
    autoUpdater.checkForUpdates().catch(() => {});
  }, 3000);
}

// ==================== PARTNER SERVERS (AUTO-IP DI MAIN PROCESS) ====================
function parseIpPortText(rawText, defaultPort = 7777) {
  const firstLine = String(rawText || '')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find(Boolean);
  if (!firstLine) return null;

  const cleaned = firstLine.replace(/^samp:\/\//i, '').replace(/\/.*$/, '').trim();
  const match = cleaned.match(/^([^:\s]+)(?::(\d+))?$/);
  if (!match) return null;

  const ip = match[1].trim();
  const port = match[2] ? Number(match[2]) : defaultPort;
  if (!ip || /[\s/\\]/.test(ip) || !Number.isInteger(port) || port < 1 || port > 65535) {
    return null;
  }
  return { ip, port };
}

async function fetchTextWithTimeout(url, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'FanLauncher/1.0',
        Accept: 'text/plain,*/*',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

function sanitizeServerForRenderer(server) {
  if (!server || typeof server !== 'object') return server;
  const { ipSourceUrl, ...safe } = server;
  return safe;
}

async function syncPartnerServers(existingServers = [], skip = new Set()) {
  let servers = Array.isArray(existingServers) ? existingServers.map((s) => ({ ...s })) : [];
  let changed = false;

  for (const p of PARTNER_SERVERS) {
    if (skip.has(p.partnerId) || !p.ipSourceUrl || !isPublicHttpUrl(p.ipSourceUrl)) continue;
    let parsed = null;
    try {
      const txt = await fetchTextWithTimeout(p.ipSourceUrl, 4500);
      parsed = parseIpPortText(txt, p.defaultPort || 7777);
    } catch {}
    // abaikan kalau sumber resmi belum diperbarui dan masih memberi IP lama
    if (!parsed || MOVED_SERVERS[srvKey(parsed)]) continue;

    const nextKey = srvKey(parsed);
    const prevPartnerIdx = servers.findIndex(
      (s) => s.partnerId === p.partnerId || srvKey(s) === nextKey
    );
    const prev = prevPartnerIdx >= 0 ? servers[prevPartnerIdx] : null;

    const mergedEntry = {
      ...(prev || {}),
      ip: parsed.ip,
      port: parsed.port,
      hostname: prev?.hostname || p.hostname || `${parsed.ip}:${parsed.port}`,
      partner: true,
      partnerId: p.partnerId,
      partnerBadge: p.partnerBadge || 'PARTNER',
      bannerUrl: p.bannerUrl || prev?.bannerUrl || '',
      imageUrl: p.imageUrl || prev?.imageUrl || '',
      password: prev?.password || '',
      rcon: prev?.rcon || '',
    };

    // Hapus entri lama dengan partnerId sama kalau IP/port berubah (hindari duplikat)
    const filtered = servers.filter(
      (s) => !(s.partnerId === p.partnerId && srvKey(s) !== nextKey)
    );
    if (filtered.length !== servers.length) {
      servers = filtered;
      changed = true;
    }

    const idx = servers.findIndex((s) => srvKey(s) === nextKey);
    if (idx >= 0) {
      const before = JSON.stringify(servers[idx]);
      servers[idx] = mergedEntry;
      if (JSON.stringify(mergedEntry) !== before) changed = true;
    } else {
      // Taruh server partnership di paling atas daftar server
      servers.unshift(mergedEntry);
      changed = true;
    }
  }

  return {
    servers: servers.map(sanitizeServerForRenderer),
    changed,
  };
}

// ==================== SA-MP USERDATA.DAT BINARY ====================
function readSampUserdata(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    return { exists: false, filePath, count: 0, servers: [] };
  }

  const buf = fs.readFileSync(filePath);
  if (buf.length < 12 || buf.toString('ascii', 0, 4) !== 'SAMP') {
    throw new Error('Format file USERDATA.DAT tidak valid (header SAMP tidak ditemukan).');
  }

  const serverCount = buf.readUInt32LE(8);
  if (serverCount > 10000) {
    throw new Error('Jumlah server di USERDATA.DAT tidak valid.');
  }

  let offset = 12;
  const readStr = () => {
    if (offset + 4 > buf.length) return '';
    const len = buf.readUInt32LE(offset);
    offset += 4;
    if (len > buf.length - offset) return '';
    const val = buf.toString('utf8', offset, offset + len);
    offset += len;
    return val;
  };

  const servers = [];
  for (let i = 0; i < serverCount; i++) {
    if (offset + 4 > buf.length) break;
    const ip = readStr().trim();
    if (offset + 4 > buf.length) break;
    const port = buf.readUInt32LE(offset);
    offset += 4;
    const hostname = readStr();
    const password = readStr();
    const rcon = readStr();

    if (ip && port >= 1 && port <= 65535) {
      servers.push({ ip, port, hostname, password, rcon });
    }
  }

  return { exists: true, filePath, count: servers.length, servers };
}

function writeSampUserdata(filePath, servers) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });

  if (fs.existsSync(filePath)) {
    try {
      fs.copyFileSync(filePath, `${filePath}.bak`);
    } catch {}
  }

  const valid = (Array.isArray(servers) ? servers : []).filter(
    (s) => s && String(s.ip || '').trim() && Number(s.port) >= 1 && Number(s.port) <= 65535
  );

  const chunks = [];
  const header = Buffer.alloc(12);
  header.write('SAMP', 0, 'ascii');
  header.writeUInt32LE(1, 4);
  header.writeUInt32LE(valid.length, 8);
  chunks.push(header);

  const pushStr = (str) => {
    const b = Buffer.from(String(str || ''), 'utf8');
    const len = Buffer.alloc(4);
    len.writeUInt32LE(b.length, 0);
    chunks.push(len, b);
  };

  for (const s of valid) {
    pushStr(String(s.ip).trim());
    const portBuf = Buffer.alloc(4);
    portBuf.writeUInt32LE(Number(s.port), 0);
    chunks.push(portBuf);
    pushStr(s.hostname || `${s.ip}:${s.port}`);
    pushStr(s.password || '');
    pushStr(s.rcon || '');
  }

  fs.writeFileSync(filePath, Buffer.concat(chunks));
  return { ok: true, count: valid.length, filePath };
}

function mergeServers(existing, incoming) {
  const map = new Map();
  for (const s of existing || []) {
    if (!s || !String(s.ip || '').trim()) continue;
    map.set(srvKey(s), {
      ...s,
      ip: String(s.ip).trim(),
      port: Number(s.port) || 7777,
      hostname: s.hostname || '',
      password: s.password || '',
      rcon: s.rcon || '',
    });
  }
  for (const s of incoming || []) {
    if (!s || !String(s.ip || '').trim()) continue;
    const k = srvKey(s);
    const prev = map.get(k);
    map.set(k, {
      ...(prev || {}),
      ...s,
      ip: String(s.ip).trim(),
      port: Number(s.port) || 7777,
      hostname: s.hostname || (prev ? prev.hostname : ''),
      password: s.password || (prev ? prev.password : ''),
      rcon: s.rcon || (prev ? prev.rcon : ''),
    });
  }
  return Array.from(map.values());
}

async function tryAutoSyncUserdata(servers) {
  const cfg = loadStore();
  if (cfg.autoSyncUserdata === false) return;
  try {
    const udPath = await resolveUserdataPath();
    writeSampUserdata(udPath, servers);
  } catch {}
}

// ==================== CONFIG & STORAGE ====================
function loadDefaultServers() {
  try {
    if (!fs.existsSync(DEFAULT_SERVERS_PATH)) return [];
    const parsed = JSON.parse(fs.readFileSync(DEFAULT_SERVERS_PATH, 'utf8'));
    if (Array.isArray(parsed)) return parsed;
    if (parsed && Array.isArray(parsed.servers)) return parsed.servers;
    return [];
  } catch (err) {
    console.error('[FanLauncher] Gagal membaca default-servers.json:', err.message);
    return [];
  }
}

// IP lama server partner -> IP baru (setelan pemain ikut dipindahkan otomatis)
const MOVED_SERVERS = { '82.25.36.26:7774': '82.47.140.10' };

function moveServers(list) {
  const seen = new Set();
  return list
    .map((s) => (s && MOVED_SERVERS[srvKey(s)] ? { ...s, ip: MOVED_SERVERS[srvKey(s)] } : s))
    .filter((s) => s && !seen.has(srvKey(s)) && seen.add(srvKey(s)));
}

function loadStore() {
  const defaults = {
    gtaPath: '',
    nickname: '',
    wallpaper: '',
    wallpaperUrl: '',
    wallpaperPath: '',
    launchMode: 'samp',
    customExe: 'samp.exe',
    customArgs: '-c -n {name} -h {ip} -p {port}',
    showCharacterSelect: true,
    autoSyncUserdata: true,
    autoMinimize: true,
    autoMinimizeOnGame: true,
    audioEnabled: true,
    audioVolume: 0.28,
    modpackUrl: '',
    newsFeedUrl: NEWS_FEED_URL,
    characterSlots: [],
    servers: loadDefaultServers(),
    history: [],
  };

  try {
    const filePath = getStorePath();
    if (!fs.existsSync(filePath)) return defaults;
    const saved = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const autoMin = saved.autoMinimizeOnGame ?? saved.autoMinimize ?? true;
    const wp = saved.wallpaperUrl || saved.wallpaper || '';
    return {
      ...defaults,
      ...saved,
      wallpaper: wp,
      wallpaperUrl: wp,
      autoMinimize: autoMin,
      autoMinimizeOnGame: autoMin,
      servers: moveServers(Array.isArray(saved.servers) ? saved.servers : defaults.servers),
      history: moveServers(Array.isArray(saved.history) ? saved.history : []),
    };
  } catch (err) {
    console.error('[FanLauncher] Gagal membaca config:', err.message);
    return defaults;
  }
}

function saveStore(patch = {}) {
  const current = loadStore();
  const next = { ...current, ...patch };

  if (patch.autoMinimizeOnGame !== undefined && patch.autoMinimize === undefined) {
    next.autoMinimize = Boolean(patch.autoMinimizeOnGame);
  } else if (patch.autoMinimize !== undefined && patch.autoMinimizeOnGame === undefined) {
    next.autoMinimizeOnGame = Boolean(patch.autoMinimize);
  }

  if (patch.wallpaperUrl !== undefined && patch.wallpaper === undefined) {
    next.wallpaper = patch.wallpaperUrl;
  } else if (patch.wallpaper !== undefined && patch.wallpaperUrl === undefined) {
    next.wallpaperUrl = patch.wallpaper;
  }

  try {
    const filePath = getStorePath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(next, null, 2), 'utf8');
  } catch (err) {
    console.error('[FanLauncher] Gagal menyimpan config:', err.message);
  }
  return next;
}

function sendToWindow(channel, data) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, data);
  }
}

function normalizePairArgs(a, b, c) {
  if (a && typeof a === 'object') return a;
  return {
    ip: a,
    port: b,
    ...(c && typeof c === 'object' ? c : {}),
  };
}

function parseValidPort(rawPort) {
  if (rawPort === undefined || rawPort === null || rawPort === '') return 7777;
  const n = Number(rawPort);
  return Number.isInteger(n) && n >= 1 && n <= 65535 ? n : NaN;
}

// ==================== NEWS FEED (Mode Dev Lokal + GitHub JSON) ====================
function normalizeNewsPayload(raw) {
  const list = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.items) ? raw.items : []);
  const allowedCats = new Set(['server', 'youtube', 'launcher', 'event', 'partner', 'browser', 'influencer']);
  const items = list
    .filter((it) => it && typeof it === 'object' && String(it.title || '').trim())
    .map((it, idx) => {
      const cat = String(it.category || 'server').trim().toLowerCase();
      return {
        id: String(it.id || `news-${idx + 1}`),
        category: allowedCats.has(cat) ? cat : 'server',
        title: String(it.title || '').trim(),
        summary: String(it.summary || '').trim(),
        date: String(it.date || '').trim(),
        image: String(it.image || '').trim(),
        url: String(it.url || '').trim(),
        urlLabel: String(it.urlLabel || '').trim(),
        featured: Boolean(it.featured),
      };
    });

  return {
    items,
    updatedAt: (!Array.isArray(raw) && raw && raw.updatedAt) ? String(raw.updatedAt) : (items[0]?.date || ''),
  };
}

async function fetchJsonWithTimeout(url, timeoutMs = 5000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'FanLauncher/1.0',
        Accept: 'application/json, text/plain',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchNewsFeed(options = {}) {
  const force = Boolean(options && options.force);

  // Saat mode dev (npm start), utamakan data/news.json lokal supaya gampang dites
  if (!app.isPackaged && fs.existsSync(LOCAL_NEWS_PATH)) {
    try {
      const rawLocal = JSON.parse(fs.readFileSync(LOCAL_NEWS_PATH, 'utf8'));
      const parsedLocal = normalizeNewsPayload(rawLocal);
      if (parsedLocal.items.length > 0) {
        return {
          ok: true,
          source: 'local',
          sourceLabel: 'Mode Dev: menampilkan berita dari data/news.json lokal.',
          updatedAt: parsedLocal.updatedAt,
          items: parsedLocal.items,
        };
      }
    } catch (err) {
      return {
        ok: false,
        source: 'local',
        items: [],
        error: `Format data/news.json error: ${err.message}`,
      };
    }
  }

  if (!force && newsCache.data && Date.now() - newsCache.at < NEWS_CACHE_TTL_MS) {
    return newsCache.data;
  }

  const cfg = loadStore();
  const feedUrl = String(cfg.newsFeedUrl || NEWS_FEED_URL).trim();

  if (feedUrl && isPublicHttpUrl(feedUrl)) {
    try {
      const raw = await fetchJsonWithTimeout(feedUrl, 5000);
      const parsed = normalizeNewsPayload(raw);
      if (parsed.items.length > 0) {
        const result = {
          ok: true,
          source: 'remote',
          sourceLabel: 'Berita tersinkronisasi dari feed online GitHub FanLauncher.',
          updatedAt: parsed.updatedAt,
          items: parsed.items,
        };
        newsCache = { at: Date.now(), data: result };
        return result;
      }
    } catch {}
  }

  // Fallback ke data/news.json lokal bila tersedia
  try {
    if (fs.existsSync(LOCAL_NEWS_PATH)) {
      const rawLocal = JSON.parse(fs.readFileSync(LOCAL_NEWS_PATH, 'utf8'));
      const parsedLocal = normalizeNewsPayload(rawLocal);
      if (parsedLocal.items.length > 0) {
        return {
          ok: true,
          source: 'local',
          sourceLabel: 'Menampilkan berita dari file lokal data/news.json.',
          updatedAt: parsedLocal.updatedAt,
          items: parsedLocal.items,
        };
      }
    }
  } catch {}

  return {
    ok: false,
    source: 'fallback',
    items: [],
    error: 'Feed berita online belum tersedia.',
  };
}

// ==================== SERVER IMAGE FETCHER ====================
function isPublicHttpUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function persistServerImage(ip, port, imageUrl) {
  if (!imageUrl) return;
  const cfg = loadStore();
  const key = srvKey({ ip, port });
  let changed = false;
  const updated = cfg.servers.map((s) => {
    if (srvKey(s) === key && s.imageUrl !== imageUrl) {
      changed = true;
      return { ...s, imageUrl };
    }
    return s;
  });
  if (changed) saveStore({ servers: updated });
}

function extractAttr(tag, attrName) {
  const re = new RegExp('\\b' + attrName + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s"\'=<>]+))', 'i');
  const m = tag.match(re);
  return m ? (m[1] || m[2] || m[3] || '').trim() : '';
}

function extractServerImageFromHtml(html, baseUrl) {
  const decode = (s) => s.replace(/&amp;/gi, '&');

  const metaTags = html.match(/<meta\b[^>]*>/gi) || [];
  for (const priority of ['og:image', 'og:image:url', 'twitter:image', 'twitter:image:src']) {
    for (const tag of metaTags) {
      const prop = (extractAttr(tag, 'property') || extractAttr(tag, 'name')).toLowerCase();
      if (prop !== priority) continue;
      const content = decode(extractAttr(tag, 'content'));
      if (!content) continue;
      try {
        const resolved = new URL(content, baseUrl).href;
        if (isPublicHttpUrl(resolved)) return { url: resolved, source: priority };
      } catch {}
    }
  }

  const linkTags = html.match(/<link\b[^>]*>/gi) || [];
  for (const relTarget of ['apple-touch-icon', 'shortcut icon', 'icon']) {
    for (const tag of linkTags) {
      const rel = extractAttr(tag, 'rel').toLowerCase();
      if (!rel.includes(relTarget)) continue;
      const href = decode(extractAttr(tag, 'href'));
      if (!href || href.startsWith('data:')) continue;
      try {
        const resolved = new URL(href, baseUrl).href;
        if (isPublicHttpUrl(resolved)) return { url: resolved, source: relTarget };
      } catch {}
    }
  }

  return null;
}

async function fetchHtmlWithTimeout(url, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) FanLauncher/1.0',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = await res.text();
    return { html, finalUrl: res.url || url };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchServerImage(ip, port, explicitWeburl = '') {
  const key = srvKey({ ip, port });
  const cached = serverImageCache.get(key);
  if (cached && Date.now() - cached.at < IMAGE_CACHE_TTL_MS) {
    return cached.data;
  }

  let weburl = String(explicitWeburl || '').trim();
  if (!weburl) {
    try {
      const info = await queryServer(ip, port, { timeoutMs: 2500 });
      weburl = String(info?.weburl || info?.rules?.weburl || info?.rules?.website || '').trim();
    } catch {}
  }

  if (!weburl || /^(none|n\/a|-|unknown|sa-mp\.com|www\.sa-mp\.com)$/i.test(weburl)) {
    const miss = { ok: false, ip, port, weburl: '', imageUrl: '', error: 'Server tidak mencantumkan weburl.' };
    serverImageCache.set(key, { at: Date.now(), data: miss });
    return miss;
  }

  const urlsToTry = /^https?:\/\//i.test(weburl)
    ? [weburl]
    : [`https://${weburl}`, `http://${weburl}`];

  let lastErr = 'Tidak dapat mengakses weburl.';
  for (const target of urlsToTry) {
    if (!isPublicHttpUrl(target)) {
      lastErr = 'weburl tidak valid.';
      continue;
    }
    try {
      const { html, finalUrl } = await fetchHtmlWithTimeout(target, 4500);
      const picked = extractServerImageFromHtml(html, finalUrl);
      if (picked) {
        const result = { ok: true, ip, port, weburl: target, imageUrl: picked.url, source: picked.source };
        serverImageCache.set(key, { at: Date.now(), data: result });
        persistServerImage(ip, port, picked.url);
        return result;
      }
      lastErr = 'Tidak ada og:image atau icon di weburl.';
    } catch (err) {
      lastErr = err.message || lastErr;
    }
  }

  const miss = { ok: false, ip, port, weburl: urlsToTry[0], imageUrl: '', error: lastErr };
  serverImageCache.set(key, { at: Date.now(), data: miss });
  return miss;
}

// ==================== GTA PROCESS WATCHER & SCANNER ====================
function isGtaRunningWin() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve(false);
    execFile(
      'tasklist',
      ['/FI', 'IMAGENAME eq gta_sa.exe', '/NH'],
      { windowsHide: true, timeout: 3000 },
      (err, stdout) => {
        if (err || !stdout) return resolve(false);
        resolve(stdout.toLowerCase().includes('gta_sa.exe'));
      }
    );
  });
}

function clearLaunchCompleteTimer() {
  if (launchCompleteTimer) {
    clearTimeout(launchCompleteTimer);
    launchCompleteTimer = null;
  }
}

function stopGtaExitWatcher() {
  if (gtaWatchDelayTimer) {
    clearTimeout(gtaWatchDelayTimer);
    gtaWatchDelayTimer = null;
  }
  if (gtaWatchTimer) {
    clearInterval(gtaWatchTimer);
    gtaWatchTimer = null;
  }
  gtaCheckInFlight = false;
}

function startGtaExitWatcher() {
  if (process.platform !== 'win32') return;
  stopGtaExitWatcher();
  gtaWatchDelayTimer = setTimeout(() => {
    gtaWatchDelayTimer = null;
    gtaWatchTimer = setInterval(async () => {
      if (gtaCheckInFlight) return;
      gtaCheckInFlight = true;
      try {
        const alive = await isGtaRunningWin();
        if (!alive) {
          stopGtaExitWatcher();
          features.endSession();
          online.clearActivity();
          features.restore();
          sendToWindow('gta-exited', { ok: true });
          if (mainWindow && !mainWindow.isDestroyed()) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.focus();
          }
        }
      } finally {
        gtaCheckInFlight = false;
      }
    }, 3000);
  }, 4000);
}

function checkGtaFolder(gtaDir) {
  const target = String(gtaDir || '').trim();
  const emptyTenrpStatus = { ready: false, missing: [], expectedCount: 0, installedCount: 0 };

  if (!target) {
    return {
      ok: false, valid: false, complete: false, canLaunchBasic: false, path: '', gtaPath: '',
      hasGtaExe: false, hasSampExe: false, hasSampDll: false, hasSampVoice: false,
      hasCleo: false, hasMoonloader: false, hasModloader: false, hasSampfuncs: false,
      files: {}, modDirs: [], missing: ['gta_sa.exe', 'samp.dll'],
      error: 'Folder GTA belum dipilih.',
      tenrpStatus: emptyTenrpStatus,
    };
  }

  try {
    if (!fs.existsSync(target) || !fs.statSync(target).isDirectory()) {
      return {
        ok: false, valid: false, complete: false, canLaunchBasic: false, path: target, gtaPath: target,
        hasGtaExe: false, hasSampExe: false, hasSampDll: false, hasSampVoice: false,
        hasCleo: false, hasMoonloader: false, hasModloader: false, hasSampfuncs: false,
        files: {}, modDirs: [], missing: ['gta_sa.exe', 'samp.dll'],
        error: 'Folder GTA tidak ditemukan.',
        tenrpStatus: emptyTenrpStatus,
      };
    }
  } catch {
    return {
      ok: false, valid: false, complete: false, canLaunchBasic: false, path: target, gtaPath: target,
      hasGtaExe: false, hasSampExe: false, hasSampDll: false, hasSampVoice: false,
      hasCleo: false, hasMoonloader: false, hasModloader: false, hasSampfuncs: false,
      files: {}, modDirs: [], missing: [],
      error: 'Folder GTA tidak dapat diakses.',
      tenrpStatus: emptyTenrpStatus,
    };
  }

  const entryMap = new Map();
  try {
    for (const ent of fs.readdirSync(target, { withFileTypes: true })) {
      entryMap.set(ent.name.toLowerCase(), ent);
    }
  } catch {}

  const has = (name) => entryMap.has(name.toLowerCase());
  const files = {
    gta_sa: has('gta_sa.exe'),
    samp_dll: has('samp.dll'),
    samp_exe: has('samp.exe'),
    sampvoice: has('sampvoice.asi'),
    cleo: has('cleo') || has('CLEO.asi'),
    moonloader: has('moonloader') || has('MoonLoader.asi'),
    modloader: has('modloader') || has('modloader.asi'),
    sampfuncs: has('SAMPFUNCS.asi'),
  };

  const modDirs = ['CLEO', 'MoonLoader', 'ModLoader', 'SAMPFUNCS'].map((dirName) => {
    const ent = entryMap.get(dirName.toLowerCase());
    if (!ent || !ent.isDirectory()) {
      return { name: dirName, exists: false, itemCount: null };
    }
    let itemCount = null;
    try {
      itemCount = fs.readdirSync(path.join(target, ent.name)).length;
    } catch {}
    return { name: dirName, exists: true, itemCount };
  });

  const missing = [];
  if (!files.gta_sa) missing.push('gta_sa.exe');
  if (!files.samp_dll) missing.push('samp.dll');

  const valid = files.gta_sa && files.samp_dll;
  let error = null;
  if (!files.gta_sa) error = 'File gta_sa.exe tidak ada di folder ini.';
  else if (!files.samp_dll) error = 'File samp.dll tidak ada (SA-MP belum terpasang).';

  const tenrpDir = resolveTenrpPackDir();
  let tenrpStatus = { ready: false, missing: [], expectedCount: 0, installedCount: 0 };
  if (tenrpDir) {
    try {
      const { files: tFiles } = collectPackEntries(tenrpDir);
      const missingTenrp = tFiles
        .filter((f) => !fs.existsSync(path.join(target, f.relPath)))
        .map((f) => f.relPath.replace(/\\/g, '/'));
      tenrpStatus = {
        ready: tFiles.length > 0 && missingTenrp.length === 0,
        missing: missingTenrp,
        expectedCount: tFiles.length,
        installedCount: tFiles.length - missingTenrp.length,
      };
    } catch {}
  }

  return {
    ok: valid,
    valid,
    complete: valid && files.samp_exe,
    canLaunchBasic: valid && files.gta_sa,
    path: target,
    gtaPath: target,
    hasGtaExe: files.gta_sa,
    hasSampDll: files.samp_dll,
    hasSampExe: files.samp_exe,
    hasSampVoice: files.sampvoice,
    hasCleo: files.cleo,
    hasMoonloader: files.moonloader,
    hasModloader: files.modloader,
    hasSampfuncs: files.sampfuncs,
    files,
    modDirs,
    missing,
    error,
    tenrpStatus,
  };
}

// ==================== BUNDLED PACK INSTALLER ====================
function resolvePackDir() {
  const candidates = [];
  if (app.isPackaged && process.resourcesPath) {
    candidates.push(path.join(process.resourcesPath, 'pack'));
  }
  candidates.push(path.join(__dirname, '..', '..', 'assets', 'pack'));
  if (!app.isPackaged && process.resourcesPath) {
    candidates.push(path.join(process.resourcesPath, 'pack'));
  }
  for (const dir of candidates) {
    try {
      if (dir && fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
        return dir;
      }
    } catch {}
  }
  return '';
}

function resolveTenrpPackDir() {
  const candidates = [];
  if (app.isPackaged && process.resourcesPath) {
    candidates.push(path.join(process.resourcesPath, 'Tenpack'));
  }
  candidates.push(path.join(__dirname, '..', '..', 'assets', 'Tenpack'));
  if (!app.isPackaged && process.resourcesPath) {
    candidates.push(path.join(process.resourcesPath, 'Tenpack'));
  }
  for (const dir of candidates) {
    try {
      if (dir && fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
        return dir;
      }
    } catch {}
  }
  return '';
}

function collectPackEntries(rootDir, currentDir = rootDir, files = [], dirs = []) {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  if (currentDir !== rootDir) {
    dirs.push(path.relative(rootDir, currentDir));
  }
  for (const ent of entries) {
    const full = path.join(currentDir, ent.name);
    if (ent.isDirectory()) {
      collectPackEntries(rootDir, full, files, dirs);
    } else if (ent.isFile()) {
      let size = 0;
      try {
        size = fs.statSync(full).size;
      } catch {}
      files.push({
        fullPath: full,
        relPath: path.relative(rootDir, full),
        size,
      });
    }
  }
  return { files, dirs };
}

function getPackInfo() {
  const packDir = resolvePackDir();
  if (!packDir) {
    return {
      available: false,
      packDir: '',
      fileCount: 0,
      totalBytes: 0,
      hasSampExe: false,
      hasSampDll: false,
      hasSampVoice: false,
      error: 'Folder paket bawaan (pack) tidak ditemukan di launcher.',
    };
  }
  try {
    const { files } = collectPackEntries(packDir);
    const totalBytes = files.reduce((acc, f) => acc + f.size, 0);
    const names = new Set(files.map((f) => f.relPath.replace(/\\/g, '/').toLowerCase()));
    return {
      available: files.length > 0,
      packDir,
      fileCount: files.length,
      totalBytes,
      hasSampExe: names.has('samp.exe'),
      hasSampDll: names.has('samp.dll'),
      hasSampVoice: names.has('sampvoice.asi'),
      error: files.length > 0 ? null : 'Folder paket bawaan (pack) kosong.',
    };
  } catch (err) {
    return {
      available: false,
      packDir,
      fileCount: 0,
      totalBytes: 0,
      hasSampExe: false,
      hasSampDll: false,
      hasSampVoice: false,
      error: err.message || 'Gagal membaca folder paket bawaan.',
    };
  }
}

function getTenrpPackInfo() {
  const packDir = resolveTenrpPackDir();
  if (!packDir) {
    return {
      available: false,
      packDir: '',
      fileCount: 0,
      totalBytes: 0,
      files: [],
      error: 'Folder paket TenRP (assets/Tenpack) tidak ditemukan di launcher.',
    };
  }
  try {
    const { files } = collectPackEntries(packDir);
    const totalBytes = files.reduce((acc, f) => acc + f.size, 0);
    return {
      available: files.length > 0,
      packDir,
      fileCount: files.length,
      totalBytes,
      files: files.map((f) => f.relPath.replace(/\\/g, '/')),
      error: files.length > 0 ? null : 'Folder paket TenRP (assets/Tenpack) kosong.',
    };
  } catch (err) {
    return {
      available: false,
      packDir,
      fileCount: 0,
      totalBytes: 0,
      files: [],
      error: err.message || 'Gagal membaca folder paket TenRP.',
    };
  }
}

async function copyFileAsync(src, dest, onChunk) {
  await fs.promises.mkdir(path.dirname(dest), { recursive: true });
  await new Promise((resolve, reject) => {
    const rs = fs.createReadStream(src);
    const ws = fs.createWriteStream(dest);
    let done = false;
    const fail = (err) => {
      if (done) return;
      done = true;
      rs.destroy();
      ws.destroy();
      reject(err);
    };
    rs.on('error', fail);
    ws.on('error', fail);
    rs.on('data', (chunk) => {
      if (onChunk) onChunk(chunk.length);
    });
    ws.on('close', () => {
      if (!done) {
        done = true;
        resolve();
      }
    });
    rs.pipe(ws);
  });
}

async function handleInstallPack(_event, payload = {}) {
  if (packInstallInFlight) {
    return { ok: false, error: 'Proses pemasangan paket sedang berjalan.' };
  }

  const opts = payload && typeof payload === 'object' ? payload : { targetDir: payload };
  const targetDir = String(opts.targetDir || loadStore().gtaPath || '').trim();
  if (!targetDir) {
    return { ok: false, error: 'Pilih folder GTA San Andreas terlebih dahulu.' };
  }

  const packDir = resolvePackDir();
  if (!packDir) {
    return { ok: false, error: 'Folder paket bawaan (pack) tidak ditemukan di launcher.' };
  }

  if (path.resolve(targetDir).toLowerCase() === path.resolve(packDir).toLowerCase()) {
    return { ok: false, error: 'Folder tujuan tidak boleh sama dengan folder paket bawaan launcher.' };
  }

  try {
    if (!fs.existsSync(targetDir) || !fs.statSync(targetDir).isDirectory()) {
      return { ok: false, error: 'Folder GTA San Andreas tidak ditemukan.' };
    }
  } catch {
    return { ok: false, error: 'Folder GTA San Andreas tidak dapat diakses.' };
  }

  let targetEntries = [];
  try {
    targetEntries = fs.readdirSync(targetDir);
  } catch {
    return { ok: false, error: 'Gagal membaca isi folder GTA San Andreas.' };
  }

  const hasGtaExe = targetEntries.some((n) => n.toLowerCase() === 'gta_sa.exe');
  if (!hasGtaExe && !opts.allowMissingGta) {
    return {
      ok: false,
      error: 'File gta_sa.exe tidak ditemukan di folder ini. Pilih folder instalasi GTA San Andreas polos terlebih dahulu.',
    };
  }

  if (await isGtaRunningWin()) {
    return {
      ok: false,
      error: 'Tutup GTA San Andreas (gta_sa.exe) terlebih dahulu sebelum memasang paket.',
    };
  }

  packInstallInFlight = true;
  try {
    const { files, dirs } = collectPackEntries(packDir);
    if (!files.length) {
      return { ok: false, error: 'Folder paket bawaan (pack) kosong.' };
    }

    const totalFiles = files.length;
    const totalBytes = files.reduce((acc, f) => acc + f.size, 0);
    let copiedFiles = 0;
    let copiedBytes = 0;
    let lastEmit = 0;

    sendToWindow('install-pack-progress', {
      stage: 'preparing',
      message: 'Menyiapkan struktur folder mod...',
      percent: 0,
      copiedFiles: 0,
      totalFiles,
      copiedBytes: 0,
      totalBytes,
      currentFile: '',
    });

    for (const relDir of dirs) {
      await fs.promises.mkdir(path.join(targetDir, relDir), { recursive: true });
    }

    const emitCopyProgress = (currentFile, force = false) => {
      const now = Date.now();
      if (!force && now - lastEmit < 100) return;
      lastEmit = now;
      const pct = totalBytes > 0
        ? Math.min(98, (copiedBytes / totalBytes) * 98)
        : Math.min(98, (copiedFiles / Math.max(1, totalFiles)) * 98);
      sendToWindow('install-pack-progress', {
        stage: 'copying',
        message: `Menyalin ${currentFile}...`,
        percent: pct,
        copiedFiles,
        totalFiles,
        copiedBytes,
        totalBytes,
        currentFile,
      });
    };

    for (const f of files) {
      const destPath = path.join(targetDir, f.relPath);
      const relLower = f.relPath.replace(/\\/g, '/').toLowerCase();

      // Backup vorbisFile.dll bawaan GTA sekali saja sebelum ditimpa ASI Loader
      if (relLower === 'vorbisfile.dll' && fs.existsSync(destPath) && !fs.existsSync(`${destPath}.bak`)) {
        try {
          fs.copyFileSync(destPath, `${destPath}.bak`);
        } catch {}
      }

      await copyFileAsync(f.fullPath, destPath, (n) => {
        copiedBytes += n;
        emitCopyProgress(f.relPath, false);
      });
      copiedFiles++;
      emitCopyProgress(f.relPath, copiedFiles === totalFiles);
    }

    sendToWindow('install-pack-progress', {
      stage: 'registering',
      message: 'Mendaftarkan folder GTA ke Registry SA-MP...',
      percent: 99,
      copiedFiles,
      totalFiles,
      copiedBytes,
      totalBytes,
      currentFile: '',
    });

    saveStore({ gtaPath: targetDir });
    if (process.platform === 'win32') {
      await writeGtaExePath(targetDir);
    }
    await tryAutoSyncUserdata(loadStore().servers);

    const scan = checkGtaFolder(targetDir);
    sendToWindow('install-pack-progress', {
      stage: 'done',
      message: 'SA-MP, Voice Chat & Mod berhasil dipasang!',
      percent: 100,
      copiedFiles,
      totalFiles,
      copiedBytes,
      totalBytes,
      currentFile: '',
    });

    return {
      ok: true,
      targetDir,
      copiedFiles,
      totalFiles,
      totalBytes,
      scan,
    };
  } catch (err) {
    const isPermErr = err && (err.code === 'EPERM' || err.code === 'EACCES');
    const msg = isPermErr
      ? 'Akses ditolak saat menyalin file. Jalankan FanLauncher sebagai Administrator atau pindahkan folder GTA ke luar Program Files.'
      : (err.message || 'Gagal memasang paket ke folder GTA.');
    return { ok: false, error: msg };
  } finally {
    packInstallInFlight = false;
  }
}

async function handleInstallTenrpPack(_event, payload = {}) {
  if (tenrpPackInstallInFlight) {
    return { ok: false, error: 'Proses pemasangan file TenRP sedang berjalan.' };
  }

  const opts = payload && typeof payload === 'object' ? payload : { targetDir: payload };
  const targetDir = String(opts.targetDir || loadStore().gtaPath || '').trim();
  if (!targetDir) {
    return { ok: false, error: 'Pilih folder GTA San Andreas terlebih dahulu.' };
  }

  const packDir = resolveTenrpPackDir();
  if (!packDir) {
    return { ok: false, error: 'Folder paket TenRP (assets/Tenpack) tidak ditemukan di launcher.' };
  }

  if (path.resolve(targetDir).toLowerCase() === path.resolve(packDir).toLowerCase()) {
    return { ok: false, error: 'Folder tujuan tidak boleh sama dengan folder paket TenRP.' };
  }

  try {
    if (!fs.existsSync(targetDir) || !fs.statSync(targetDir).isDirectory()) {
      return { ok: false, error: 'Folder GTA San Andreas tidak ditemukan.' };
    }
  } catch {
    return { ok: false, error: 'Folder GTA San Andreas tidak dapat diakses.' };
  }

  if (await isGtaRunningWin()) {
    return {
      ok: false,
      error: 'Tutup GTA San Andreas (gta_sa.exe) terlebih dahulu sebelum memasang file TenRP.',
    };
  }

  tenrpPackInstallInFlight = true;
  try {
    const { files, dirs } = collectPackEntries(packDir);
    if (!files.length) {
      return { ok: false, error: 'Folder paket TenRP (assets/Tenpack) kosong.' };
    }

    const totalFiles = files.length;
    const totalBytes = files.reduce((acc, f) => acc + f.size, 0);
    let copiedFiles = 0;
    let copiedBytes = 0;
    let lastEmit = 0;

    sendToWindow('install-tenrp-pack-progress', {
      stage: 'preparing',
      message: 'Menyiapkan file Ten Roleplay...',
      percent: 0,
      copiedFiles: 0,
      totalFiles,
      copiedBytes: 0,
      totalBytes,
      currentFile: '',
    });

    for (const relDir of dirs) {
      await fs.promises.mkdir(path.join(targetDir, relDir), { recursive: true });
    }

    const emitCopyProgress = (currentFile, force = false) => {
      const now = Date.now();
      if (!force && now - lastEmit < 100) return;
      lastEmit = now;
      const pct = totalBytes > 0
        ? Math.min(99, (copiedBytes / totalBytes) * 99)
        : Math.min(99, (copiedFiles / Math.max(1, totalFiles)) * 99);
      sendToWindow('install-tenrp-pack-progress', {
        stage: 'copying',
        message: `Menyalin ${currentFile}...`,
        percent: pct,
        copiedFiles,
        totalFiles,
        copiedBytes,
        totalBytes,
        currentFile,
      });
    };

    for (const f of files) {
      const destPath = path.join(targetDir, f.relPath);
      await copyFileAsync(f.fullPath, destPath, (n) => {
        copiedBytes += n;
        emitCopyProgress(f.relPath, false);
      });
      copiedFiles++;
      emitCopyProgress(f.relPath, copiedFiles === totalFiles);
    }

    const scan = checkGtaFolder(targetDir);
    sendToWindow('install-tenrp-pack-progress', {
      stage: 'done',
      message: 'File wajib Ten Roleplay berhasil dipasang!',
      percent: 100,
      copiedFiles,
      totalFiles,
      copiedBytes,
      totalBytes,
      currentFile: '',
    });

    return {
      ok: true,
      targetDir,
      copiedFiles,
      totalFiles,
      totalBytes,
      scan,
    };
  } catch (err) {
    const isPermErr = err && (err.code === 'EPERM' || err.code === 'EACCES');
    const isBusyErr = err && err.code === 'EBUSY';
    const msg = isPermErr
      ? 'Akses ditolak saat menyalin file. Jalankan FanLauncher sebagai Administrator.'
      : isBusyErr
        ? `File sedang dipakai oleh program lain (${err.path || 'tutup GTA/SA-MP dulu'}).`
        : (err.message || 'Gagal memasang file TenRP ke folder GTA.');
    return { ok: false, error: msg };
  } finally {
    tenrpPackInstallInFlight = false;
  }
}

// ==================== MODPACK DOWNLOADER ====================
function downloadFileWithRedirects(rawUrl, destPath, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    if (downloadCancelled) return reject(new Error('CANCELLED'));

    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch (err) {
      return reject(err);
    }
    if (!/^https?:$/i.test(parsed.protocol)) {
      return reject(new Error('URL harus memakai http:// atau https://'));
    }

    const client = parsed.protocol === 'https:' ? https : http;
    let settled = false;
    const finish = (err) => {
      if (settled) return;
      settled = true;
      if (err) reject(err);
      else resolve();
    };

    const req = client.get(
      parsed,
      { headers: { 'User-Agent': 'FanLauncher/1.0' } },
      (res) => {
        if (downloadCancelled) {
          res.resume();
          return finish(new Error('CANCELLED'));
        }
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirectsLeft > 0) {
          res.resume();
          const next = new URL(res.headers.location, parsed).href;
          return downloadFileWithRedirects(next, destPath, redirectsLeft - 1)
            .then(() => finish(null))
            .catch((e) => finish(e));
        }
        if (res.statusCode !== 200) {
          res.resume();
          return finish(new Error(`Server merespons HTTP ${res.statusCode}`));
        }

        const totalBytes = Number(res.headers['content-length']) || 0;
        let downloadedBytes = 0;
        const startTime = Date.now();
        let lastEmit = 0;
        const fileStream = fs.createWriteStream(destPath);
        activeDownloadStream = fileStream;

        res.on('data', (chunk) => {
          downloadedBytes += chunk.length;
          const now = Date.now();
          if (now - lastEmit >= 150 || (totalBytes && downloadedBytes >= totalBytes)) {
            lastEmit = now;
            const elapsedSec = Math.max(0.1, (now - startTime) / 1000);
            const speedBps = downloadedBytes / elapsedSec;
            const percent = totalBytes ? (downloadedBytes / totalBytes) * 100 : 0;
            const etaSeconds = totalBytes && speedBps > 0
              ? Math.max(0, Math.round((totalBytes - downloadedBytes) / speedBps))
              : null;
            sendToWindow('download-progress', {
              stage: 'downloading',
              percent,
              downloadedBytes,
              totalBytes,
              speedBps,
              etaSeconds,
            });
          }
        });

        res.pipe(fileStream);

        fileStream.on('finish', () => {
          activeDownloadStream = null;
          fileStream.close(() => finish(downloadCancelled ? new Error('CANCELLED') : null));
        });

        fileStream.on('error', (err) => {
          activeDownloadStream = null;
          finish(err);
        });

        res.on('error', (err) => {
          fileStream.destroy();
          activeDownloadStream = null;
          finish(err);
        });
      }
    );

    activeDownloadReq = req;
    req.on('error', (err) => finish(err));
  });
}

async function extractZip(zipPath, targetDir) {
  fs.mkdirSync(targetDir, { recursive: true });
  if (process.platform === 'win32') {
    await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-Command', 'Expand-Archive -LiteralPath $env:FAN_ZIP -DestinationPath $env:FAN_DST -Force'],
      { env: { ...process.env, FAN_ZIP: zipPath, FAN_DST: targetDir } }
    );
  } else {
    await execFileAsync('unzip', ['-o', zipPath, '-d', targetDir]);
  }
}

// ==================== WINDOW SETUP ====================
function getWindowIcon() {
  const candidates = [
    path.join(__dirname, '..', '..', 'assets', 'icon.png'),
    path.join(__dirname, '..', '..', 'build', 'icon.ico'),
    path.join(__dirname, '..', '..', 'assets', 'icon.ico'),
  ];
  for (const p of candidates) {
    if (!fs.existsSync(p)) continue;
    const img = nativeImage.createFromPath(p);
    if (!img.isEmpty()) return img;
  }
  return undefined;
}

function normalizeLaunchPayload(payload, cfg, regGtaPath) {
  let obj = payload;
  if (typeof payload === 'string') {
    obj = { address: payload };
  } else if (!obj || typeof obj !== 'object') {
    obj = {};
  }

  const srv = obj.server || obj.selectedServer || obj.target || obj.entry || {};

  let rawIp =
    obj.ip ?? obj.host ?? obj.serverIp ?? obj.address ?? obj.endpoint ??
    srv.ip ?? srv.host ?? srv.serverIp ?? srv.address ?? srv.endpoint ?? '';
  let rawPort = obj.port ?? obj.serverPort ?? srv.port ?? srv.serverPort;

  rawIp = String(rawIp || '').trim().replace(/^samp:\/\//i, '').replace(/\/.*$/, '');
  const pair = rawIp.match(/^([^:\s]+):(\d+)$/);
  if (pair) {
    rawIp = pair[1];
    if (!rawPort) rawPort = Number(pair[2]);
  }

  return {
    ip: rawIp,
    port: Number(rawPort) || 7777,
    hostname: String(obj.hostname ?? srv.hostname ?? obj.serverName ?? '').trim(),
    nickname: sanitizeNickname(
      obj.nickname ?? obj.nick ?? obj.name ?? obj.playerName ?? cfg.nickname ?? ''
    ),
    password: String(obj.password ?? srv.password ?? ''),
    gtaPath: String(
      obj.gtaPath ?? obj.gtaDir ?? obj.path ?? cfg.gtaPath ?? regGtaPath ?? ''
    ).trim(),
    launchMode: obj.launchMode || cfg.launchMode || 'samp',
    customExe: obj.customExe || cfg.customExe || '',
    customArgs: obj.customArgs || cfg.customArgs || '-c -n {name} -h {ip} -p {port}',
    forceSampExe: Boolean(obj.forceSampExe),
  };
}

function revealMainWindow() {
  if (mainWindowShown) return;
  mainWindowShown = true;

  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.webContents
      .executeJavaScript("document.body.classList.add('fade-out')")
      .catch(() => {});
    setTimeout(() => {
      if (splashWindow && !splashWindow.isDestroyed()) splashWindow.close();
      splashWindow = null;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.show();
        mainWindow.focus();
      }
    }, 420);
  } else if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
    mainWindow.focus();
  }
}

function createSplashAndMain() {
  const startedAt = Date.now();
  let mainReady = false;
  mainWindowShown = false;

  const splashPath = path.join(__dirname, '..', 'renderer', 'splash.html');
  if (fs.existsSync(splashPath)) {
    splashWindow = new BrowserWindow({
      width: 500,
      height: 310,
      frame: false,
      transparent: true,
      resizable: false,
      movable: false,
      center: true,
      alwaysOnTop: true,
      skipTaskbar: false,
      icon: getWindowIcon(),
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    splashWindow.loadFile(splashPath);
    splashWindow.on('closed', () => {
      splashWindow = null;
    });
  }

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 760,
    minWidth: 960,
    minHeight: 620,
    frame: false,
    backgroundColor: '#0b0e14',
    show: false,
    icon: getWindowIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const tryShow = () => {
    if (!mainReady && splashWindow) return;
    const elapsed = Date.now() - startedAt;
    const wait = splashWindow ? Math.max(0, SPLASH_MIN_MS - elapsed) : 0;
    setTimeout(revealMainWindow, wait);
  };

  mainWindow.once('ready-to-show', () => {
    mainReady = true;
    tryShow();
  });

  setTimeout(() => {
    mainReady = true;
    revealMainWindow();
  }, 5000);

  mainWindow.on('maximize', () => sendToWindow('window-state', { maximized: true }));
  mainWindow.on('unmaximize', () => sendToWindow('window-state', { maximized: false }));
  mainWindow.on('closed', () => {
    clearLaunchCompleteTimer();
    stopGtaExitWatcher();
    mainWindow = null;
  });

  mainWindow.webContents.on('did-fail-load', (_e, code, desc) => {
    console.error(`[FanLauncher] Gagal memuat UI (${code}): ${desc}`);
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
}

// ==================== HANDLERS ====================
async function handleDetectRegistry(_event) {
  const reg = await detectSampRegistry();
  if (!reg.gtaPath) {
    return {
      ...reg,
      ...checkGtaFolder(''),
      registry: reg,
      scan: checkGtaFolder(''),
      error: 'Folder GTA belum terdeteksi otomatis di Registry SA-MP.',
    };
  }
  const scan = checkGtaFolder(reg.gtaPath);
  if (scan.valid) saveStore({ gtaPath: scan.path });
  return { ...reg, ...scan, registry: reg, scan };
}

async function handlePickGtaFolder(_event) {
  const res = await dialog.showOpenDialog(mainWindow || undefined, {
    title: 'Pilih Folder GTA San Andreas',
    properties: ['openDirectory'],
  });
  if (res.canceled || !res.filePaths.length) {
    return { ok: false, canceled: true, valid: false };
  }

  const scan = checkGtaFolder(res.filePaths[0]);
  if (scan.valid) {
    saveStore({ gtaPath: scan.path });
    if (process.platform === 'win32') {
      await writeGtaExePath(scan.path);
    }
  }
  return { ...scan, canceled: false };
}

async function handleLaunchGame(_event, payload = {}) {
  clearLaunchCompleteTimer();
  const cfg = loadStore();
  const reg = await detectSampRegistry();
  const normalized = normalizeLaunchPayload(payload, cfg, reg.gtaPath);

  if (normalized.gtaPath && fs.existsSync(normalized.gtaPath)) {
    saveStore({ gtaPath: normalized.gtaPath });
  }
  if (normalized.nickname.length >= 3) {
    saveStore({ nickname: normalized.nickname });
  }

  if (clientSyncBusy) {
    return { ok: false, error: 'Client sedang diperbarui.' };
  }
  clientSyncBusy = true;
  try {
    if (await isGtaRunningWin()) {
      return { ok: false, error: 'Tutup GTA San Andreas terlebih dahulu.' };
    }
    // pulihkan sisa Mode Aman sebelumnya sebelum memulai lagi
    features.restore();
    if (payload && payload.safeMode) {
      try {
        features.disable(normalized.gtaPath);
      } catch (err) {
        features.restore();
        return { ok: false, error: `Mode Aman gagal: ${err.message}` };
      }
    } else {
      const sync = await syncClient(normalized.gtaPath, { ip: normalized.ip, port: normalized.port }, (st) => sendToWindow('launch-status', st));
      if (!sync.ok) return sync;
    }
  } finally {
    clientSyncBusy = false;
  }

  let result;
  try {
    result = await launchSequence(normalized, (status) => {
      sendToWindow('launch-status', status);

      if (status.step === 'running' || status.step === 'launched_unconfirmed') {
        const delay = status.step === 'running' ? 1600 : 2400;
        clearLaunchCompleteTimer();
        launchCompleteTimer = setTimeout(() => {
          launchCompleteTimer = null;
          sendToWindow('launch-complete', {
            ok: true,
            step: status.step,
            ip: normalized.ip,
            port: normalized.port,
          });
          const latestCfg = loadStore();
          if (
            status.step === 'running' &&
            (latestCfg.autoMinimizeOnGame ?? latestCfg.autoMinimize) !== false &&
            mainWindow &&
            !mainWindow.isDestroyed()
          ) {
            mainWindow.minimize();
          }
        }, delay);

        if (status.step === 'running') {
          features.startSession(normalized);
          online.setActivity(normalized.hostname);
          startGtaExitWatcher();
        }
      }
    });
  } catch (err) {
    features.restore();
    return { ok: false, error: err.message || 'Gagal menjalankan game.' };
  }

  if (payload && payload.safeMode) {
    if (result && result.ok) features.watchRestore();
    else features.restore();
  }

  if (result && result.ok && normalized.ip) {
    const histEntry = {
      ip: normalized.ip,
      port: normalized.port,
      hostname: normalized.hostname || `${normalized.ip}:${normalized.port}`,
      password: normalized.password || '',
      lastPlayedAt: new Date().toISOString(),
    };
    const latestHistory = loadStore().history;
    const updatedHistory = [
      histEntry,
      ...latestHistory.filter((h) => srvKey(h) !== srvKey(histEntry)),
    ].slice(0, 30);
    saveStore({ history: updatedHistory });
    return { ...result, history: updatedHistory };
  }

  return result || { ok: false, error: 'Gagal menjalankan game.' };
}

// ==================== IPC REGISTRATION ====================
// Window Controls (mendukung nama channel asli & alias pendek)
const onWinMin = () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
};
const onWinMax = () => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
};
const onWinClose = () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
};
ipcMain.on('win-minimize', onWinMin);
ipcMain.on('win-min', onWinMin);
ipcMain.on('win-maximize', onWinMax);
ipcMain.on('win-max', onWinMax);
ipcMain.on('win-close', onWinClose);

// Auto-Updater IPC
ipcMain.handle('check-for-updates', async () => {
  if (!app.isPackaged) {
    return { ok: false, dev: true, message: 'Auto-update hanya aktif di versi build (.exe).' };
  }
  try {
    const res = await autoUpdater.checkForUpdates();
    return { ok: true, version: res?.updateInfo?.version || app.getVersion() };
  } catch (err) {
    return { ok: false, error: err?.message || 'Gagal memeriksa update.' };
  }
});

ipcMain.handle('update:last', () => lastUpdate);

ipcMain.handle('install-update', async () => {
  if (await isGtaRunningWin()) return { ok: false, error: 'Tutup GTA San Andreas dulu.' };
  if (app.isPackaged) {
    autoUpdater.quitAndInstall();
  }
  return { ok: true };
});

// News Feed IPC
ipcMain.handle('fetch-news', async (_e, opts = {}) => fetchNewsFeed(opts));

// Bootstrap & Config
ipcMain.handle('get-bootstrap', async () => {
  let config = loadStore();
  const registry = await detectSampRegistry();
  const gtaPath = config.gtaPath || registry.gtaPath || '';
  const scan = checkGtaFolder(gtaPath);
  const nickname = config.nickname || registry.playerName || '';
  const defaultWallpaper = getDefaultWallpaperUrl();
  const activeWallpaper = config.wallpaperUrl || config.wallpaper || defaultWallpaper;
  const udPath = await resolveUserdataPath();

  let userdata = { exists: false, filePath: udPath, count: 0 };
  let servers = config.servers;
  try {
    const ud = readSampUserdata(udPath);
    userdata = { exists: ud.exists, filePath: ud.filePath, count: ud.count };
    if (ud.exists && ud.servers.length > 0 && servers.length === 0 && !fs.existsSync(getStorePath())) {
      servers = ud.servers;
      config = saveStore({ servers });
    }
  } catch {}

  // Sinkronisasi diam-diam IP terbaru server partnership (tanpa membocorkan link ipserver.txt)
  // daftar partner dari data/partners.json di GitHub (bisa diubah tanpa rilis)
  const { partners } = await online.load();
  try {
    const moved = online.applyPartners(servers, partners);
    if (JSON.stringify(moved) !== JSON.stringify(servers)) {
      servers = moved;
      config = saveStore({ servers });
    }
    const skip = new Set(partners.filter((p) => !p.autoIp).map((p) => p.partnerId));
    const partnerSync = await syncPartnerServers(servers, skip);
    servers = partnerSync.servers;
    if (partnerSync.changed) {
      config = saveStore({ servers });
    }
  } catch {}

  const version = app.getVersion();
  const serverImages = {};
  // 1. Muat logo / banner server yang sudah tersimpan permanen di config
  for (const s of servers) {
    const img = s && (s.imageUrl || s.bannerUrl);
    if (img) {
      const k = srvKey(s);
      serverImages[k] = img;
      if (!serverImageCache.has(k)) {
        serverImageCache.set(k, {
          at: Date.now(),
          data: { ok: true, ip: s.ip, port: s.port, imageUrl: img },
        });
      }
    }
  }
  // 2. Timpa dengan cache RAM jika ada yang lebih baru
  for (const [key, val] of serverImageCache.entries()) {
    if (val.data?.ok && val.data.imageUrl) serverImages[key] = val.data.imageUrl;
  }

  return {
    ok: true,
    version,
    partners,
    appVersion: version,
    config: {
      ...config,
      gtaPath,
      nickname,
      wallpaper: activeWallpaper,
      wallpaperUrl: activeWallpaper,
      defaultWallpaper,
    },
    servers,
    favorites: servers,
    history: config.history,
    registry,
    scan,
    pack: getPackInfo(),
    tenrpPack: getTenrpPackInfo(),
    userdata,
    wallpaper: activeWallpaper,
    wallpaperUrl: activeWallpaper,
    defaultWallpaper,
    userdataPath: udPath,
    userdataExists: userdata.exists,
    injectorReady: Boolean(findInjectorExe()),
    serverImages,
    platform: process.platform,
  };
});

ipcMain.handle('save-config', async (_e, patch = {}) => {
  const next = saveStore(patch);
  const scan = checkGtaFolder(next.gtaPath);
  return { ok: true, config: next, scan };
});

ipcMain.handle('save-nickname', async (_e, nickname) => {
  const res = await writePlayerName(nickname);
  if (res && res.ok) saveStore({ nickname: res.nickname });
  return res;
});

// Files & Registry
ipcMain.handle('select-gta-folder', handlePickGtaFolder);
ipcMain.handle('gta:pick-folder', handlePickGtaFolder);
ipcMain.handle('detect-registry', handleDetectRegistry);
ipcMain.handle('gta:auto-detect', handleDetectRegistry);
ipcMain.handle('scan-gta', async (_e, customPath) => checkGtaFolder(customPath || loadStore().gtaPath));
ipcMain.handle('gta:check-folder', async (_e, gtaDir) => checkGtaFolder(gtaDir || loadStore().gtaPath));

// Bundled Pack Installer
ipcMain.handle('get-pack-info', async () => getPackInfo());
ipcMain.handle('install-pack', handleInstallPack);

// TenRP Pack Installer (assets/Tenpack)
ipcMain.handle('tenrp:pack-info', async () => getTenrpPackInfo());
ipcMain.handle('get-tenrp-pack-info', async () => getTenrpPackInfo());
ipcMain.handle('tenrp:install-pack', handleInstallTenrpPack);
ipcMain.handle('install-tenrp-pack', handleInstallTenrpPack);

ipcMain.handle('select-wallpaper', async () => {
  const res = await dialog.showOpenDialog(mainWindow || undefined, {
    title: 'Pilih Wallpaper FanLauncher',
    properties: ['openFile'],
    filters: [{ name: 'Gambar', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }],
  });
  if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };

  const src = res.filePaths[0];
  const ext = path.extname(src) || '.png';
  const dest = path.join(app.getPath('userData'), `wallpaper${ext}`);
  try {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    if (path.resolve(src) !== path.resolve(dest)) fs.copyFileSync(src, dest);
  } catch {}
  const finalPath = fs.existsSync(dest) ? dest : src;
  const url = `${pathToFileURL(finalPath).href}?t=${Date.now()}`;
  saveStore({ wallpaper: url, wallpaperUrl: url, wallpaperPath: finalPath });
  return { ok: true, path: finalPath, wallpaperPath: finalPath, wallpaper: url, url, wallpaperUrl: url };
});

ipcMain.handle('reset-wallpaper', async () => {
  const defUrl = getDefaultWallpaperUrl();
  saveStore({ wallpaper: '', wallpaperUrl: '', wallpaperPath: '' });
  return { ok: true, wallpaper: defUrl, defaultWallpaper: defUrl, url: defUrl, wallpaperUrl: defUrl };
});

ipcMain.handle('open-folder', async (_e, targetPath) => {
  const dir = String(targetPath || loadStore().gtaPath || '').trim();
  if (!dir || !fs.existsSync(dir)) return { ok: false, error: 'Folder tidak ditemukan.' };
  const errMsg = await shell.openPath(dir);
  return errMsg ? { ok: false, error: errMsg } : { ok: true };
});

ipcMain.handle('open-external', async (_e, url) => {
  const value = String(url || '').trim();
  if (!/^(https?:|samp:)\/\//i.test(value)) {
    return { ok: false, error: 'URL tidak didukung.' };
  }
  try {
    await shell.openExternal(value);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message || 'Gagal membuka tautan.' };
  }
});

// Servers & Query
ipcMain.handle('add-server', async (_e, entry = {}) => {
  const raw = String(entry.ip || '').trim().replace(/^samp:\/\//i, '').replace(/\/.*$/, '');
  const ip = raw.trim();
  const port = parseValidPort(entry.port);
  if (!ip || /[\s/\\]/.test(ip) || Number.isNaN(port)) {
    return { ok: false, error: 'IP atau Port tidak valid.' };
  }
  const cfg = loadStore();
  const targetKey = srvKey({ ip, port });
  const exists = cfg.servers.some((s) => srvKey(s) === targetKey);
  const servers = exists
    ? cfg.servers
    : [...cfg.servers, { ...entry, ip, port }];
  saveStore({ servers });
  if (!exists) await tryAutoSyncUserdata(servers);
  return { ok: true, servers, added: !exists };
});

ipcMain.handle('remove-server', async (_e, a, b) => {
  const payload = normalizePairArgs(a, b);
  const ip = String(payload.ip || '').trim();
  const port = parseValidPort(payload.port);
  if (!ip || Number.isNaN(port)) {
    return { ok: false, error: 'IP atau Port tidak valid.' };
  }
  const cfg = loadStore();
  const targetKey = srvKey({ ip, port });
  const servers = cfg.servers.filter((s) => srvKey(s) !== targetKey);
  saveStore({ servers });
  await tryAutoSyncUserdata(servers);
  return { ok: true, servers };
});

ipcMain.handle('query-server', async (_e, a, b, c) => {
  const payload = normalizePairArgs(a, b, c);
  const ip = String(payload.ip || '').trim();
  const port = parseValidPort(payload.port);
  if (!ip || Number.isNaN(port)) {
    return { online: false, error: 'IP atau Port tidak valid.' };
  }
  try {
    const info = await queryServer(ip, port, {
      timeoutMs: payload.timeoutMs || 3000,
      precisePing: Boolean(payload.precisePing),
      includeRules: Boolean(payload.includeRules),
      includePlayers: Boolean(payload.includePlayers),
    });
    const out = { ip, port, ...(info || {}) };
    if (out.online) {
      const key = srvKey({ ip, port });
      const cached = serverImageCache.get(key);
      if (cached && cached.data?.ok) {
        out.imageUrl = cached.data.imageUrl;
      } else {
        const weburl = out.weburl || out.rules?.weburl || out.rules?.website || '';
        if (weburl) {
          fetchServerImage(ip, port, weburl)
            .then((imgRes) => {
              if (imgRes.ok) sendToWindow('server-image-updated', imgRes);
            })
            .catch(() => {});
        }
      }
    }
    return out;
  } catch (err) {
    return { ip, port, online: false, error: err.message };
  }
});

ipcMain.handle('fetch-server-image', async (_e, a, b, c) => {
  const payload = (a && typeof a === 'object')
    ? a
    : { ip: a, port: b, weburl: typeof c === 'string' ? c : (c?.weburl || '') };
  const ip = String(payload.ip || '').trim();
  const port = parseValidPort(payload.port);
  if (!ip || Number.isNaN(port)) {
    return { ok: false, imageUrl: '', error: 'IP atau Port tidak valid.' };
  }
  return fetchServerImage(ip, port, payload.weburl || '');
});

// SA-MP USERDATA.DAT Import / Export
ipcMain.handle('import-userdata', async () => {
  try {
    const udPath = await resolveUserdataPath();
    const ud = readSampUserdata(udPath);
    if (!ud.exists) {
      return { ok: false, error: `File USERDATA.DAT tidak ditemukan di ${udPath}` };
    }
    const merged = mergeServers(loadStore().servers, ud.servers);
    saveStore({ servers: merged });
    return {
      ok: true,
      servers: merged,
      count: ud.count,
      filePath: ud.filePath,
    };
  } catch (err) {
    return { ok: false, error: err.message || 'Gagal membaca USERDATA.DAT.' };
  }
});

ipcMain.handle('export-userdata', async () => {
  try {
    const udPath = await resolveUserdataPath();
    const servers = loadStore().servers;
    return writeSampUserdata(udPath, servers);
  } catch (err) {
    return { ok: false, error: err.message || 'Gagal menulis USERDATA.DAT.' };
  }
});

// Modpack Download & Extract
ipcMain.handle('start-download', async (_e, payload = {}) => {
  const url = String(payload.url || '').trim();
  const targetDir = String(payload.targetDir || '').trim();
  const extract = Boolean(payload.extract);
  if (!url || !targetDir) {
    return { ok: false, error: 'URL atau folder tujuan belum diisi.' };
  }

  downloadCancelled = false;
  const tempFile = path.join(os.tmpdir(), `fanlauncher-dl-${Date.now()}.zip`);
  activeDownloadZip = tempFile;

  try {
    await downloadFileWithRedirects(url, tempFile);
    if (downloadCancelled) return { ok: false, cancelled: true };

    if (extract) {
      sendToWindow('download-progress', {
        stage: 'extracting',
        message: 'Mengekstrak arsip ke folder GTA...',
      });
      await extractZip(tempFile, targetDir);
    } else {
      fs.mkdirSync(targetDir, { recursive: true });
      let fileName = 'modpack.zip';
      try {
        const base = path.basename(new URL(url).pathname);
        if (base) fileName = base.replace(/[<>:"/\\|?*]/g, '_');
      } catch {}
      fs.copyFileSync(tempFile, path.join(targetDir, fileName));
    }
    return { ok: true };
  } catch (err) {
    if (downloadCancelled || err.message === 'CANCELLED') {
      return { ok: false, cancelled: true };
    }
    return { ok: false, error: err.message || 'Gagal mengunduh file.' };
  } finally {
    activeDownloadReq = null;
    activeDownloadStream = null;
    if (tempFile && fs.existsSync(tempFile)) {
      try { fs.unlinkSync(tempFile); } catch {}
    }
    activeDownloadZip = null;
  }
});

ipcMain.handle('cancel-download', async () => {
  downloadCancelled = true;
  if (activeDownloadReq) {
    try { activeDownloadReq.destroy(); } catch {}
    activeDownloadReq = null;
  }
  if (activeDownloadStream) {
    try { activeDownloadStream.destroy(); } catch {}
    activeDownloadStream = null;
  }
  if (activeDownloadZip) {
    try { fs.unlinkSync(activeDownloadZip); } catch {}
    activeDownloadZip = null;
  }
  return { ok: true };
});

// Launch Game
ipcMain.handle('launch-game', handleLaunchGame);
ipcMain.handle('gta:play-via-samp', handleLaunchGame);
ipcMain.handle('cancel-launch', async () => {
  cancelSync();
  clearLaunchCompleteTimer();
  stopGtaExitWatcher();
  return cancelLaunchSequence();
});

// App Lifecycle
app.on('before-quit', () => {
  clearLaunchCompleteTimer();
  stopGtaExitWatcher();
});

app.whenReady().then(() => {
  createSplashAndMain();
  setupAutoUpdater();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createSplashAndMain();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});