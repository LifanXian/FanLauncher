// Paket FanClient (assets/FanLauncherpack) dipasang ke folder GTA, seperti paket TenRP
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const hash = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

function packDir() {
  return [
    process.resourcesPath && path.join(process.resourcesPath, 'FanLauncherpack'),
    path.join(__dirname, '..', '..', 'assets', 'FanLauncherpack'),
  ].find((d) => d && fs.existsSync(d));
}

function list(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? list(full, base) : [path.relative(base, full)];
  });
}

module.exports = function registerFanPack(ipcMain, getGtaPath, isGtaRunning) {
  async function info() {
    const dir = packDir();
    const gta = await getGtaPath();
    const files = dir ? list(dir) : [];
    const gtaOk = Boolean(gta && fs.existsSync(path.join(gta, 'gta_sa.exe')));
    const installed = gtaOk && files.length > 0 && files.every((f) => {
      const dest = path.join(gta, f);
      return fs.existsSync(dest) && hash(dest) === hash(path.join(dir, f));
    });
    const present = gtaOk && files.some((f) => fs.existsSync(path.join(gta, f)));
    return { available: files.length > 0, files, gtaOk, installed, present };
  }

  async function change(remove) {
    try {
      const state = await info();
      if (!state.available) return { ok: false, error: 'Folder assets/FanLauncherpack kosong atau tidak ada.' };
      if (!state.gtaOk) return { ok: false, error: 'Folder GTA San Andreas belum valid.' };
      if (await isGtaRunning()) return { ok: false, error: 'Tutup GTA San Andreas terlebih dahulu.' };
      const gta = await getGtaPath();
      for (const f of state.files) {
        const dest = path.join(gta, f);
        if (remove) {
          fs.rmSync(dest, { force: true });
          if (fs.existsSync(`${dest}.asli`)) fs.renameSync(`${dest}.asli`, dest);
        } else {
          const src = path.join(packDir(), f);
          fs.mkdirSync(path.dirname(dest), { recursive: true });
          if (f !== 'FanClient.asi' && fs.existsSync(dest) && !fs.existsSync(`${dest}.asli`) && hash(dest) !== hash(src)) {
            fs.copyFileSync(dest, `${dest}.asli`);
          }
          fs.copyFileSync(src, dest);
        }
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  ipcMain.handle('fanpack:info', info);
  ipcMain.handle('fanpack:install', () => change(false));
  ipcMain.handle('fanpack:remove', () => change(true));
};
