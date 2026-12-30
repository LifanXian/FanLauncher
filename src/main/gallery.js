// Galeri: hanya admin yang bisa menambah (lewat GitHub), semua pemain bisa melihat
const fs = require('fs');
const path = require('path');

const RAW = 'https://raw.githubusercontent.com/LifanXian/FanLauncher/main/';
const ROOT = path.join(__dirname, '..', '..');
const LOCAL = path.join(ROOT, 'data', 'gallery.json');

module.exports = function registerGallery(ipcMain, app) {
  const normalize = (raw, local) => (Array.isArray(raw?.items) ? raw.items : [])
    .filter((it) => it && typeof it.image === 'string')
    .map((it) => {
      let image = it.image;
      if (!/^https?:\/\//i.test(image)) {
        const rel = image.replace(/^(\.\.\/|\.\/|\/)+/, '');
        image = local ? `../../${rel}` : RAW + encodeURI(rel);
      }
      return { ...it, image };
    });

  const readLocal = () => normalize(JSON.parse(fs.readFileSync(LOCAL, 'utf8')), true);

  ipcMain.handle('gallery:fetch', async () => {
    try {
      // mode dev (npm start): pakai file lokal supaya gampang dites
      if (!app.isPackaged) return { ok: true, items: readLocal() };
      const res = await fetch(`${RAW}data/gallery.json?t=${Date.now()}`, { signal: AbortSignal.timeout(6000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return { ok: true, items: normalize(await res.json(), false) };
    } catch (err) {
      return { ok: false, items: [], error: err.message };
    }
  });
};
