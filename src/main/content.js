// Konten yang bisa diubah admin lewat GitHub (cinematic & event) tanpa rilis ulang
const fs = require('fs');
const path = require('path');

const RAW = 'https://raw.githubusercontent.com/LifanXian/FanLauncher/main/';
const ROOT = path.join(__dirname, '..', '..');

module.exports = function registerContent(ipcMain, app) {
  async function readJson(name) {
    const local = path.join(ROOT, 'data', name);
    if (app.isPackaged) {
      try {
        const res = await fetch(`${RAW}data/${name}?t=${Date.now()}`, { signal: AbortSignal.timeout(5000) });
        if (res.ok) return await res.json();
      } catch {}
    }
    return JSON.parse(fs.readFileSync(local, 'utf8'));
  }

  // file yang ikut di launcher dipakai langsung, yang baru diambil dari GitHub
  function asset(value) {
    if (typeof value !== 'string' || !value) return '';
    if (/^https:\/\//i.test(value)) return value;
    if (!value.startsWith('assets/') || value.includes('..')) return '';
    return fs.existsSync(path.join(ROOT, value)) ? `../../${value}` : RAW + encodeURI(value);
  }

  ipcMain.handle('content:cinematic', async () => {
    try {
      const cfg = await readJson('cinematic.json');
      const scenes = (cfg.scenes || []).map((s) => ({ ...s, image: asset(s.image) })).filter((s) => s.image);
      return { ok: scenes.length > 0, duration: cfg.duration, hold: cfg.hold, music: asset(cfg.music), scenes };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('content:events', async () => {
    try {
      return { ok: true, items: (await readJson('events.json')).items || [] };
    } catch {
      return { ok: false, items: [] };
    }
  });

  return { readJson };
};
