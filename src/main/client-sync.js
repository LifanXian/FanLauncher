// Sinkronisasi file client (map, skin, HUD, plugin) dari manifest.json sebelum game dibuka.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');

const MANIFEST_URL = 'https://raw.githubusercontent.com/LifanXian/FanClient/main/manifest.json';
const REGISTRY_URL = 'https://raw.githubusercontent.com/LifanXian/FanLauncher/main/data/client-servers.json';
const STATE_FILE = '.fanclient.json'; // daftar file resmi yang pernah dipasang launcher
const CACHE_DIR = 'fanclient-cache';   // unduhan tiap server, terpisah
const ACTIVE_DIR = path.join('modloader', '_fanserver'); // hanya berisi aset server yang sedang dimasuki
const ASSET_EXT = new Set(['.dff', '.txd', '.col', '.ifp', '.ipl', '.ide', '.wav', '.mp3', '.ogg']);
const MAX_FILE = 200 * 1048576;
const MAX_TOTAL = 2048 * 1048576;
const MAX_COUNT = 5000;
let controller = null;

function safePath(root, rel) {
  const full = path.resolve(root, rel);
  const back = path.relative(path.resolve(root), full);
  if (!back || back.startsWith('..') || path.isAbsolute(back)) throw new Error(`Path tidak aman: ${rel}`);
  return full;
}

async function sha256(file) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function needsDownload(dest, entry) {
  try {
    const st = await fs.promises.stat(dest);
    return st.size !== entry.size || (await sha256(dest)) !== entry.sha256;
  } catch {
    return true;
  }
}

async function download(url, dest, entry, signal, onBytes) {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status} untuk ${entry.path}`);
  await fs.promises.mkdir(path.dirname(dest), { recursive: true });
  const tmp = `${dest}.part`;
  try {
    const body = Readable.fromWeb(res.body);
    let got = 0;
    body.on('data', (c) => {
      got += c.length;
      if (got > entry.size) body.destroy(new Error(`Ukuran file melebihi manifest: ${entry.path}`));
      else onBytes(c.length);
    });
    await pipeline(body, fs.createWriteStream(tmp), { signal });
    if ((await sha256(tmp)) !== entry.sha256) throw new Error(`File rusak (hash beda): ${entry.path}`);
    if (fs.existsSync(dest) && !fs.existsSync(`${dest}.asli`)) await fs.promises.copyFile(dest, `${dest}.asli`);
    await fs.promises.rename(tmp, dest);
  } finally {
    await fs.promises.rm(tmp, { force: true });
  }
}

function checkUrl(raw) {
  const u = new URL(raw);
  const local = u.hostname === '127.0.0.1' || u.hostname === 'localhost';
  if (u.protocol !== 'https:' && !local) throw new Error('Manifest harus https');
  return u.href;
}

async function fetchJson(url, signal) {
  const res = await fetch(`${checkUrl(url)}?t=${Date.now()}`, { signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function readJson(file, fallback) {
  try { return JSON.parse(await fs.promises.readFile(file, 'utf8')); } catch { return fallback; }
}

// Aset dari server pihak ketiga: hanya nama yang wajar dan jenis file tanpa kode
function assetAllowed(rel) {
  const parts = String(rel).split('/');
  const clean = parts.every((p) => /^[A-Za-z0-9 _().-]+$/.test(p) && !/^\.|[. ]$/.test(p));
  return clean && ASSET_EXT.has(path.extname(rel).toLowerCase());
}

function validate(manifest, serverOnly) {
  const files = manifest && manifest.files;
  if (!Array.isArray(files) || files.length > MAX_COUNT) throw new Error('manifest tidak valid');
  let total = 0;
  for (const f of files) {
    const ok = typeof f.path === 'string' && Number.isInteger(f.size) && f.size >= 0 && f.size <= MAX_FILE && /^[0-9a-f]{64}$/.test(f.sha256);
    if (!ok) throw new Error('isi manifest tidak valid');
    if (serverOnly && !assetAllowed(f.path)) throw new Error(`Jenis file tidak diizinkan: ${f.path}`);
    total += f.size;
  }
  if (total > MAX_TOTAL) throw new Error('total file server terlalu besar');
  return files;
}

// Unduh file yang belum ada / berubah ke folder root
async function fetchFiles(root, files, manifestUrl, signal, status) {
  const todo = [];
  for (const entry of files) {
    const dest = safePath(root, entry.path);
    if (await needsDownload(dest, entry)) todo.push({ entry, dest });
  }
  const total = todo.reduce((n, t) => n + t.entry.size, 0) || 1;
  let done = 0;
  let last = 0;
  for (const { entry, dest } of todo) {
    const url = new URL(`files/${entry.path.split('/').map(encodeURIComponent).join('/')}`, manifestUrl).href;
    await download(url, dest, entry, signal, (n) => {
      done += n;
      if (Date.now() - last > 150) {
        last = Date.now();
        status(Math.min(100, (done / total) * 100), `${entry.path} (${(done / 1048576).toFixed(1)} / ${(total / 1048576).toFixed(1)} MB)`);
      }
    });
  }
  return todo.length;
}

// File resmi FanStudio: boleh berisi plugin, dipasang langsung ke folder GTA
async function syncOfficial(gtaDir, url, signal, status) {
  let files;
  try {
    status(0, 'Memeriksa file FanStudio...');
    files = validate(await fetchJson(url, signal), false);
  } catch (err) {
    if (signal.aborted) throw err;
    status(100, `Cek update dilewati (${err.message})`);
    return 0;
  }
  const count = await fetchFiles(gtaDir, files, url, signal, status);
  const statePath = path.join(gtaDir, STATE_FILE);
  const old = await readJson(statePath, []);
  const now = files.map((f) => f.path);
  for (const rel of old.filter((p) => !now.includes(p))) {
    const dest = safePath(gtaDir, rel);
    await fs.promises.rm(dest, { force: true });
    if (fs.existsSync(`${dest}.asli`)) await fs.promises.rename(`${dest}.asli`, dest);
  }
  await fs.promises.writeFile(statePath, JSON.stringify(now));
  return count;
}

// File server: disimpan di cache per server, lalu disalin ke folder aktif
async function syncServer(gtaDir, server, registryUrl, signal, status) {
  const active = path.join(gtaDir, ACTIVE_DIR);
  await fs.promises.rm(active, { recursive: true, force: true }); // buang aset server sebelumnya
  const cacheRoot = path.join(gtaDir, CACHE_DIR);
  const registryCache = path.join(cacheRoot, 'registry.json');
  await fs.promises.mkdir(cacheRoot, { recursive: true });

  let registry;
  try {
    registry = await fetchJson(registryUrl, signal);
    await fs.promises.writeFile(registryCache, JSON.stringify(registry));
  } catch (err) {
    if (signal.aborted) throw err;
    registry = await readJson(registryCache, { servers: [] });
  }

  const key = `${server.ip}:${server.port}`.toLowerCase();
  const found = (registry.servers || []).find((s) => `${s.ip}:${s.port}`.toLowerCase() === key);
  if (!found) return 0; // server tidak terdaftar: masuk tanpa aset tambahan

  const dir = path.join(cacheRoot, crypto.createHash('sha256').update(key).digest('hex').slice(0, 16));
  const saved = path.join(dir, 'manifest.json');
  const store = path.join(dir, 'files');
  let manifest;
  let online = true;
  try {
    status(0, `Memeriksa file ${found.name || key}...`);
    manifest = await fetchJson(found.manifest, signal);
  } catch (err) {
    if (signal.aborted) throw err;
    online = false;
    manifest = await readJson(saved, null);
    if (!manifest) return 0;
  }
  const files = validate(manifest, true);
  await fs.promises.mkdir(store, { recursive: true });
  const count = online ? await fetchFiles(store, files, checkUrl(found.manifest), signal, status) : 0;
  if (online) await fs.promises.writeFile(saved, JSON.stringify(manifest));

  for (const entry of files) {
    const src = safePath(store, entry.path);
    if (await needsDownload(src, entry)) continue;
    const dest = safePath(active, entry.path);
    await fs.promises.mkdir(path.dirname(dest), { recursive: true });
    await fs.promises.copyFile(src, dest);
  }
  return count;
}

async function syncClient(gtaDir, server, onStatus = () => {}, urls = {}) {
  controller = new AbortController();
  const { signal } = controller;
  const status = (percent, detail) => onStatus({ step: 'sync', percent, title: 'Memperbarui client', detail });

  if (!gtaDir || !fs.existsSync(path.join(gtaDir, 'gta_sa.exe'))) {
    return { ok: false, error: 'Folder GTA San Andreas tidak valid.' };
  }
  try {
    let updated = await syncOfficial(gtaDir, urls.official || MANIFEST_URL, signal, status);
    updated += await syncServer(gtaDir, server || {}, urls.registry || REGISTRY_URL, signal, status);
    status(100, updated ? `${updated} file diperbarui` : 'Client sudah terbaru');
    return { ok: true, updated };
  } catch (err) {
    if (signal.aborted) return { ok: false, cancelled: true, error: 'Dibatalkan.' };
    await fs.promises.rm(path.join(gtaDir, ACTIVE_DIR), { recursive: true, force: true });
    return { ok: false, error: `Gagal memperbarui client: ${err.message}` };
  }
}

function cancelSync() {
  if (controller) controller.abort();
}

module.exports = { syncClient, cancelSync };
