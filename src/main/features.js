// v1.0.8: Mode Aman, riwayat durasi main, export/import setelan
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const EXTRA_MODS = ['FanClient.asi', 'tencustom.asi']; // mod tambahan yang dilewati di Mode Aman
const OFF = '.safeoff';
const INI_ROOTS = ['.', 'cleo', 'moonloader/config', 'modloader'];
const iniKey = (rel) => (rel === '.' ? 'root' : rel.replace(/\//g, '__'));
// setelan yang bisa menjalankan program / khusus per PC: tidak boleh datang dari file import
const LOCAL_ONLY = ['gtaPath', 'launchMode', 'customExe', 'customArgs', 'modpackUrl', 'newsFeedUrl',
  'wallpaper', 'wallpaperUrl', 'wallpaperPath'];

function powershell(command) {
  return new Promise((resolve, reject) => execFile('powershell.exe', ['-NoProfile', '-Command', command],
    { windowsHide: true }, (err) => (err ? reject(err) : resolve())));
}
const quote = (s) => `'${s.replace(/'/g, "''")}'`;

module.exports = function registerFeatures(ipcMain, { app, dialog, loadStore, saveStore, getGtaPath, isGtaRunning, checkFiles }) {
  // ---------- Mode Aman ----------
  const marker = () => path.join(app.getPath('userData'), 'safe-mode.json');
  let restoreTimer = null;

  function extraModFiles(gta) {
    let official = [];
    try {
      official = JSON.parse(fs.readFileSync(path.join(gta, '.fanclient.json'), 'utf8'));
    } catch {}
    const asi = (Array.isArray(official) ? official : [])
      .filter((f) => typeof f === 'string' && /\.asi$/i.test(f) && !f.includes('..') && !path.isAbsolute(f));
    return [...new Set([...EXTRA_MODS, ...asi])];
  }

  function restore() {
    clearInterval(restoreTimer);
    restoreTimer = null;
    let data;
    try {
      data = JSON.parse(fs.readFileSync(marker(), 'utf8'));
    } catch {
      return;
    }
    let failed = false;
    for (const name of data.files || []) {
      const full = path.join(data.gta, name);
      const off = full + OFF;
      try {
        if (!fs.existsSync(off)) continue;
        // kalau file baru sudah ada (dipasang ulang), salinan lama tidak diperlukan
        if (fs.existsSync(full)) fs.rmSync(off);
        else fs.renameSync(off, full);
      } catch (err) {
        failed = true;
        console.error(`[FanLauncher] Gagal memulihkan ${name}:`, err.message);
      }
    }
    if (!failed) fs.rmSync(marker(), { force: true });
  }

  function disable(gta) {
    const files = extraModFiles(gta).filter((f) => fs.existsSync(path.join(gta, f)));
    // marker ditulis lebih dulu supaya tetap bisa dipulihkan kalau launcher tertutup di tengah jalan
    fs.mkdirSync(path.dirname(marker()), { recursive: true });
    fs.writeFileSync(marker(), JSON.stringify({ gta, files }));
    for (const name of files) {
      const full = path.join(gta, name);
      fs.rmSync(full + OFF, { force: true });
      fs.renameSync(full, full + OFF);
    }
    // aset per-server hanya salinan sementara, dibuat ulang saat masuk normal
    fs.rmSync(path.join(gta, 'modloader', '_fanserver'), { recursive: true, force: true });
    return files;
  }

  // pulihkan setelah GTA ditutup; kalau GTA tidak pernah muncul, pulihkan setelah 90 detik
  function watchRestore() {
    clearInterval(restoreTimer);
    const started = Date.now();
    let seen = false;
    restoreTimer = setInterval(async () => {
      if (await isGtaRunning()) seen = true;
      else if (seen || Date.now() - started > 90000) restore();
    }, 5000);
  }

  app.whenReady().then(async () => {
    if (!(await isGtaRunning())) restore();
    else watchRestore();
  });

  // ---------- Cek karantina otomatis ----------
  ipcMain.handle('tools:autocheck', async () => {
    if (await isGtaRunning()) return { ok: false };
    const problems = [];

    // file bawaan launcher sendiri (hanya ada di versi terpasang)
    for (const name of app.isPackaged ? ['Tenpack', 'FanLauncherpack'] : []) {
      const dir = path.join(process.resourcesPath, name);
      if (!fs.existsSync(dir) || !fs.readdirSync(dir).length) {
        problems.push({ file: `${name} (bawaan launcher)`, status: 'hilang' });
      }
    }

    const res = await checkFiles();
    if (res.ok) problems.push(...res.problems);

    // mod tambahan yang dulu terpasang tapi sekarang lenyap (dilaporkan sekali saja)
    const gta = await getGtaPath();
    if (gta && fs.existsSync(path.join(gta, 'gta_sa.exe'))) {
      const seen = loadStore().seenMods || [];
      const present = EXTRA_MODS.filter((f) => fs.existsSync(path.join(gta, f)));
      for (const f of seen) {
        if (!present.includes(f) && !fs.existsSync(path.join(gta, f + OFF)) && !problems.some((p) => p.file === f)) {
          problems.push({ file: f, status: 'hilang' });
        }
      }
      saveStore({ seenMods: present });
    }
    return { ok: true, problems };
  });

  // ---------- Riwayat main ----------
  let session = null;

  function startSession(info) {
    session = { key: `${info.ip}:${info.port}`, name: info.hostname || `${info.ip}:${info.port}`, start: Date.now() };
  }

  function endSession() {
    if (!session) return;
    const durationSec = Math.round((Date.now() - session.start) / 1000);
    if (durationSec >= 30) {
      const list = loadStore().playtime || [];
      saveStore({
        playtime: [{ key: session.key, name: session.name, at: new Date(session.start).toISOString(), durationSec }, ...list].slice(0, 1000),
      });
    }
    session = null;
  }

  app.on('before-quit', endSession);

  ipcMain.handle('playtime:list', () => ({ ok: true, items: loadStore().playtime || [] }));
  ipcMain.handle('playtime:clear', () => {
    saveStore({ playtime: [] });
    return { ok: true };
  });

  // ---------- Export / Import ----------
  ipcMain.handle('settings:export', async () => {
    let temp;
    try {
      const stamp = new Date().toISOString().slice(0, 10);
      const { filePath } = await dialog.showSaveDialog({
        title: 'Simpan Setelan FanLauncher',
        defaultPath: path.join(app.getPath('documents'), `FanLauncher-setelan-${stamp}.zip`),
        filters: [{ name: 'Setelan FanLauncher', extensions: ['zip'] }],
      });
      if (!filePath) return { ok: false, canceled: true };

      temp = fs.mkdtempSync(path.join(os.tmpdir(), 'fanexport-'));
      fs.writeFileSync(path.join(temp, 'config.json'), JSON.stringify({ version: 1, config: loadStore() }, null, 2));

      let iniCount = 0;
      const gta = await getGtaPath();
      for (const rel of gta ? INI_ROOTS : []) {
        const dir = path.join(gta, rel);
        if (!fs.existsSync(dir)) continue;
        for (const f of fs.readdirSync(dir).filter((n) => /\.ini$/i.test(n))) {
          const dest = path.join(temp, 'ini', iniKey(rel), f);
          fs.mkdirSync(path.dirname(dest), { recursive: true });
          fs.copyFileSync(path.join(dir, f), dest);
          iniCount++;
        }
      }
      await powershell(`Compress-Archive -Path (Join-Path ${quote(temp)} '*') -DestinationPath ${quote(filePath)} -Force`);
      return { ok: true, path: filePath, iniCount };
    } catch (err) {
      return { ok: false, error: err.message };
    } finally {
      if (temp) fs.rmSync(temp, { recursive: true, force: true });
    }
  });

  ipcMain.handle('settings:import', async () => {
    let temp;
    try {
      if (await isGtaRunning()) return { ok: false, error: 'Tutup GTA San Andreas terlebih dahulu.' };
      const { filePaths } = await dialog.showOpenDialog({
        title: 'Pilih file setelan FanLauncher',
        properties: ['openFile'],
        filters: [{ name: 'Setelan FanLauncher', extensions: ['zip'] }],
      });
      if (!filePaths || !filePaths[0]) return { ok: false, canceled: true };

      temp = fs.mkdtempSync(path.join(os.tmpdir(), 'fanimport-'));
      await powershell(`Expand-Archive -LiteralPath ${quote(filePaths[0])} -DestinationPath ${quote(temp)} -Force`);
      const file = path.join(temp, 'config.json');
      if (!fs.existsSync(file)) return { ok: false, error: 'File setelan tidak valid.' };
      const incoming = { ...JSON.parse(fs.readFileSync(file, 'utf8')).config };
      LOCAL_ONLY.forEach((k) => delete incoming[k]);
      saveStore(incoming);

      let iniCount = 0;
      const gta = await getGtaPath();
      if (gta && fs.existsSync(path.join(gta, 'gta_sa.exe'))) {
        for (const rel of INI_ROOTS) {
          const dir = path.join(temp, 'ini', iniKey(rel));
          if (!fs.existsSync(dir)) continue;
          for (const f of fs.readdirSync(dir).filter((n) => /\.ini$/i.test(n))) {
            const dest = path.join(gta, rel, f);
            fs.mkdirSync(path.dirname(dest), { recursive: true });
            if (fs.existsSync(dest)) fs.copyFileSync(dest, `${dest}.bak`);
            fs.copyFileSync(path.join(dir, f), dest);
            iniCount++;
          }
        }
      }
      return { ok: true, iniCount };
    } catch (err) {
      return { ok: false, error: err.message };
    } finally {
      if (temp) fs.rmSync(temp, { recursive: true, force: true });
    }
  });

  return { disable, restore, watchRestore, startSession, endSession };
};
