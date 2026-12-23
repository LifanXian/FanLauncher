const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const { execFile } = require('child_process');
const { findUserdataPath } = require('./samp-userdata');

const REQUIRED_FILES = [
  { name: 'gta_sa.exe', label: 'GTA San Andreas Executable', critical: true },
  { name: 'samp.exe', label: 'SA-MP Client Launcher', critical: true },
  { name: 'samp.dll', label: 'SA-MP Core Library', critical: true },
  { name: 'vorbisFile.dll', label: 'Audio / ASI Loader Hook', critical: false }
];

const OPTIONAL_MOD_DIRS = [
  { name: 'modloader', label: 'ModLoader (Mod Mobil/Skin/Tekstur)' },
  { name: 'moonloader', label: 'MoonLoader (Script .lua)' },
  { name: 'cleo', label: 'CLEO Scripts' }
];

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / Math.pow(1024, i)).toFixed(i >= 2 ? 1 : 0)} ${units[i]}`;
}

function scanGtaFolder(gtaPath) {
  if (!gtaPath || !fs.existsSync(gtaPath)) {
    return { valid: false, gtaPath: gtaPath || '', message: 'Folder GTA San Andreas belum dipilih atau tidak ditemukan.', files: [], modDirs: [] };
  }

  const files = REQUIRED_FILES.map((item) => {
    const full = path.join(gtaPath, item.name);
    const exists = fs.existsSync(full);
    let size = 0;
    if (exists) {
      try { size = fs.statSync(full).size; } catch {}
    }
    return { ...item, exists, size, sizeText: exists ? formatBytes(size) : 'Tidak ditemukan' };
  });

  const modDirs = OPTIONAL_MOD_DIRS.map((item) => {
    const full = path.join(gtaPath, item.name);
    let exists = false;
    let count = 0;
    if (fs.existsSync(full)) {
      exists = true;
      try { count = fs.readdirSync(full).length; } catch {}
    }
    return { ...item, exists, itemCount: count };
  });

  const hasGtaExe = files[0].exists;
  const hasSampExe = files[1].exists;
  const hasSampDll = files[2].exists;
  const userdataPath = findUserdataPath();
  const gtaSaSet = path.join(path.dirname(path.dirname(userdataPath)), 'gta_sa.set');

  return {
    valid: hasGtaExe && hasSampExe && hasSampDll,
    canLaunchBasic: hasGtaExe && hasSampExe,
    gtaPath,
    files,
    modDirs,
    hasGtaSet: fs.existsSync(gtaSaSet)
  };
}

let activeRequest = null;
let activeTmpPath = null;
let cancelledFlag = false;

function cancelDownload() {
  cancelledFlag = true;
  if (activeRequest) {
    try { activeRequest.destroy(); } catch {}
    activeRequest = null;
  }
  if (activeTmpPath && fs.existsSync(activeTmpPath)) {
    try { fs.unlinkSync(activeTmpPath); } catch {}
    activeTmpPath = null;
  }
  return { ok: true };
}

function followAndDownload(rawUrl, destPath, onProgress, redirectCount = 0) {
  return new Promise((resolve, reject) => {
    if (redirectCount > 10) return reject(new Error('Terlalu banyak redirect URL.'));
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return reject(new Error('Format URL unduhan tidak valid.'));
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return reject(new Error('URL harus memakai http:// atau https://'));
    }

    const client = parsed.protocol === 'https:' ? https : http;
    const req = client.get(
      rawUrl,
      {
        headers: { 'User-Agent': 'FanLauncher/1.0 (FanStudio SA-MP Client)' }
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          const nextUrl = new URL(res.headers.location, rawUrl).toString();
          return resolve(followAndDownload(nextUrl, destPath, onProgress, redirectCount + 1));
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`Server merespons HTTP ${res.statusCode}`));
        }

        const totalBytes = parseInt(res.headers['content-length'] || '0', 10) || 0;
        let downloadedBytes = 0;
        let lastTime = Date.now();
        let lastBytes = 0;
        let speedBps = 0;

        const fileStream = fs.createWriteStream(destPath);
        activeTmpPath = destPath;

        res.on('data', (chunk) => {
          if (cancelledFlag) return;
          downloadedBytes += chunk.length;
          const now = Date.now();
          if (now - lastTime >= 180) {
            const elapsedSec = Math.max(0.05, (now - lastTime) / 1000);
            speedBps = (downloadedBytes - lastBytes) / elapsedSec;
            lastTime = now;
            lastBytes = downloadedBytes;
            const percent = totalBytes > 0 ? Math.min(100, (downloadedBytes / totalBytes) * 100) : 0;
            const etaSeconds = totalBytes > 0 && speedBps > 0 ? Math.ceil((totalBytes - downloadedBytes) / speedBps) : null;
            onProgress({
              stage: 'downloading',
              downloadedBytes,
              totalBytes,
              percent,
              speedBps,
              etaSeconds
            });
          }
        });

        res.pipe(fileStream);

        fileStream.on('finish', () => {
          fileStream.close(() => {
            if (cancelledFlag) return reject(new Error('CANCELLED'));
            activeRequest = null;
            onProgress({
              stage: 'downloading',
              downloadedBytes,
              totalBytes: totalBytes || downloadedBytes,
              percent: 100,
              speedBps,
              etaSeconds: 0
            });
            resolve({ destPath, bytes: downloadedBytes });
          });
        });

        fileStream.on('error', (err) => {
          try { fs.unlinkSync(destPath); } catch {}
          reject(err);
        });
      }
    );

    activeRequest = req;
    req.on('error', (err) => {
      if (cancelledFlag) return reject(new Error('CANCELLED'));
      reject(err);
    });
  });
}

function extractZip(zipPath, targetDir) {
  return new Promise((resolve, reject) => {
    if (process.platform === 'win32') {
      execFile(
        'powershell.exe',
        ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', 'Expand-Archive -LiteralPath $env:FL_ZIP -DestinationPath $env:FL_DEST -Force'],
        {
          windowsHide: true,
          env: { ...process.env, FL_ZIP: zipPath, FL_DEST: targetDir },
          timeout: 600000
        },
        (err, _stdout, stderr) => {
          if (!err) return resolve({ ok: true });
          // Fallback to Windows built-in tar.exe (faster for large zip files)
          execFile('tar.exe', ['-xf', zipPath, '-C', targetDir], { windowsHide: true, timeout: 600000 }, (err2, _s2, stderr2) => {
            if (!err2) return resolve({ ok: true });
            reject(new Error(stderr || stderr2 || err.message));
          });
        }
      );
    } else {
      execFile('unzip', ['-o', zipPath, '-d', targetDir], { timeout: 600000 }, (err, _s, stderr) => {
        if (err) return reject(new Error(stderr || err.message));
        resolve({ ok: true });
      });
    }
  });
}

async function downloadAndInstall({ url, targetDir, extract = true }, onProgress) {
  if (!url || !targetDir) {
    return { ok: false, error: 'URL atau folder tujuan kosong.' };
  }
  if (!fs.existsSync(targetDir)) {
    try { fs.mkdirSync(targetDir, { recursive: true }); } catch (err) {
      return { ok: false, error: `Gagal membuat folder tujuan: ${err.message}` };
    }
  }

  cancelledFlag = false;
  let ext = '.zip';
  let fileName = 'fanlauncher_package.zip';
  try {
    const u = new URL(url);
    const base = path.basename(u.pathname);
    if (base && base.includes('.')) {
      fileName = base.replace(/[^A-Za-z0-9._-]/g, '_');
      ext = path.extname(fileName).toLowerCase();
    }
  } catch {}

  const tmpPath = path.join(targetDir, `.fl_dl_${fileName}`);
  try {
    await followAndDownload(url, tmpPath, onProgress);
    const isZip = ext === '.zip';
    if (extract && isZip) {
      onProgress({ stage: 'extracting', percent: 100, message: 'Mengekstrak arsip ke folder GTA...' });
      await extractZip(tmpPath, targetDir);
      try { fs.unlinkSync(tmpPath); } catch {}
      activeTmpPath = null;
      onProgress({ stage: 'done', percent: 100, message: 'Selesai! Semua file sudah diekstrak.' });
      return { ok: true, extracted: true, targetDir };
    } else {
      const finalPath = path.join(targetDir, fileName);
      if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath);
      fs.renameSync(tmpPath, finalPath);
      activeTmpPath = null;
      onProgress({ stage: 'done', percent: 100, message: `File tersimpan: ${fileName}` });
      return { ok: true, extracted: false, filePath: finalPath };
    }
  } catch (err) {
    if (fs.existsSync(tmpPath)) {
      try { fs.unlinkSync(tmpPath); } catch {}
    }
    activeTmpPath = null;
    if (err.message === 'CANCELLED') {
      onProgress({ stage: 'cancelled', percent: 0, message: 'Unduhan dibatalkan.' });
      return { ok: false, cancelled: true, error: 'Unduhan dibatalkan.' };
    }
    onProgress({ stage: 'error', percent: 0, message: err.message });
    return { ok: false, error: err.message };
  }
}

module.exports = {
  scanGtaFolder,
  downloadAndInstall,
  cancelDownload
};