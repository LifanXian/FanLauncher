// Cek & perbaiki file mod, dan kumpulkan log untuk laporan bug
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const PROGRAM = /\.(asi|dll|exe|cs|cleo)$/i; // config (.ini) tidak disentuh supaya setelan pemain aman
const hash = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

function walk(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? walk(full, base) : [path.relative(base, full)];
  });
}

const packDir = (name) => [
  process.resourcesPath && path.join(process.resourcesPath, name),
  path.join(ROOT, 'assets', name),
].find((d) => d && fs.existsSync(d));

module.exports = function registerTools(ipcMain, { app, shell, getGtaPath, isGtaRunning }) {
  const gtaValid = (gta) => Boolean(gta && fs.existsSync(path.join(gta, 'gta_sa.exe')));

  function scan(gta) {
    const problems = [];
    let total = 0;
    for (const name of ['pack', 'FanLauncherpack']) {
      const dir = packDir(name);
      if (!dir) continue;
      // FanClient opsional: hanya dicek kalau pernah dipasang
      if (name === 'FanLauncherpack' && !walk(dir).some((f) => fs.existsSync(path.join(gta, f)))) continue;
      for (const file of walk(dir).filter((f) => PROGRAM.test(f))) {
        total++;
        const src = path.join(dir, file);
        const dest = path.join(gta, file);
        if (!fs.existsSync(dest)) problems.push({ file, status: 'hilang', src, dest });
        else if (hash(dest) !== hash(src)) problems.push({ file, status: 'berbeda', src, dest });
      }
    }
    return { total, problems };
  }

  async function run(repair) {
    try {
      const gta = await getGtaPath();
      if (!gtaValid(gta)) return { ok: false, error: 'Folder GTA San Andreas belum valid.' };
      if (repair && await isGtaRunning()) return { ok: false, error: 'Tutup GTA San Andreas terlebih dahulu.' };
      const { total, problems } = scan(gta);
      if (repair) {
        for (const p of problems) {
          fs.mkdirSync(path.dirname(p.dest), { recursive: true });
          if (p.status === 'berbeda' && !fs.existsSync(`${p.dest}.bak`)) fs.copyFileSync(p.dest, `${p.dest}.bak`);
          fs.copyFileSync(p.src, p.dest);
        }
      }
      return { ok: true, total, problems: problems.map(({ file, status }) => ({ file, status })) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  // nama user Windows disamarkan sebelum dikirim ke orang lain
  const redact = (text) => text.replace(/([A-Za-z]:\\Users\\)[^\\\r\n]+/g, '$1***');

  async function collectLogs() {
    try {
      const gta = await getGtaPath();
      if (!gtaValid(gta)) return { ok: false, error: 'Folder GTA San Andreas belum valid.' };
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'fanlog-'));
      const logs = ['FanClient.log', 'cleo.log', 'modloader/modloader.log', 'SilentPatchSA.log'];
      for (const rel of logs) {
        const src = path.join(gta, rel);
        if (!fs.existsSync(src)) continue;
        const text = fs.readFileSync(src, 'utf8').slice(-300000);
        fs.writeFileSync(path.join(temp, path.basename(rel)), redact(text));
      }
      const mods = ['.', 'cleo', 'moonloader', 'modloader'].flatMap((folder) => {
        const dir = path.join(gta, folder);
        if (!fs.existsSync(dir)) return [];
        return fs.readdirSync(dir)
          .filter((f) => folder === 'modloader' || /\.(asi|cs|cleo|lua|luac|sf)$/i.test(f))
          .map((f) => `${folder}/${f}`);
      });
      fs.writeFileSync(path.join(temp, 'info.txt'), [
        `FanLauncher ${app.getVersion()}`, `Windows ${os.release()}`, '', 'Mod terpasang:', ...mods,
      ].join('\r\n'));

      const zip = path.join(app.getPath('desktop'), `FanLauncher-log-${stamp}.zip`);
      const quote = (s) => `'${s.replace(/'/g, "''")}'`;
      await new Promise((resolve, reject) => execFile('powershell.exe', [
        '-NoProfile', '-Command',
        `Compress-Archive -Path (Join-Path ${quote(temp)} '*') -DestinationPath ${quote(zip)} -Force`,
      ], { windowsHide: true }, (err) => (err ? reject(err) : resolve())));
      fs.rmSync(temp, { recursive: true, force: true });
      shell.showItemInFolder(zip);
      return { ok: true, path: zip };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  ipcMain.handle('tools:check', () => run(false));
  ipcMain.handle('tools:repair', () => run(true));
  ipcMain.handle('tools:logs', collectLogs);
  return { run };
};
