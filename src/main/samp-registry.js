const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');

const REG_KEY = 'HKCU\\Software\\SAMP';

function sanitizeNickname(name) {
  if (!name || typeof name !== 'string') return '';
  // SA-MP rules: max 24 chars, alphanumeric + _ [ ] . ( ) $ @ =
  const cleaned = name.trim().replace(/\s+/g, '_').replace(/[^A-Za-z0-9_\[\]\.\(\)\$@\=]/g, '');
  return cleaned.slice(0, 24);
}

function queryRegValue(valueName) {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') {
      return resolve(null);
    }
    execFile('reg', ['query', REG_KEY, '/v', valueName], { windowsHide: true, timeout: 4000 }, (err, stdout) => {
      if (err || !stdout) return resolve(null);
      const lines = stdout.split(/\r?\n/);
      for (const line of lines) {
        const match = line.match(new RegExp(`\\s+${valueName}\\s+REG_SZ\\s+(.+)$`, 'i'));
        if (match && match[1]) {
          return resolve(match[1].trim());
        }
      }
      resolve(null);
    });
  });
}

function setRegValue(valueName, valueData) {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') {
      return resolve({ ok: false, reason: 'Bukan sistem Windows (mode pratinjau).' });
    }
    execFile(
      'reg',
      ['add', REG_KEY, '/v', valueName, '/t', 'REG_SZ', '/d', String(valueData), '/f'],
      { windowsHide: true, timeout: 4000 },
      (err, _stdout, stderr) => {
        if (err) {
          return resolve({ ok: false, reason: stderr || err.message });
        }
        resolve({ ok: true });
      }
    );
  });
}

async function detectSampRegistry() {
  const [exePath, playerName] = await Promise.all([
    queryRegValue('gta_sa_exe'),
    queryRegValue('PlayerName')
  ]);

  let gtaPath = '';
  let exists = false;
  if (exePath) {
    const dir = path.dirname(exePath);
    if (fs.existsSync(dir)) {
      gtaPath = dir;
      exists = fs.existsSync(path.join(dir, 'gta_sa.exe'));
    }
  }

  return {
    isWindows: process.platform === 'win32',
    gtaExeReg: exePath || '',
    gtaPath,
    gtaExists: exists,
    playerName: sanitizeNickname(playerName || '')
  };
}

async function writePlayerName(nickname) {
  const clean = sanitizeNickname(nickname);
  if (clean.length < 3) {
    return { ok: false, reason: 'Nickname minimal 3 karakter (tanpa spasi).' };
  }
  const res = await setRegValue('PlayerName', clean);
  return { ...res, nickname: clean };
}

async function writeGtaExePath(gtaDir) {
  if (!gtaDir) return { ok: false, reason: 'Folder GTA kosong.' };
  const exePath = path.join(gtaDir, 'gta_sa.exe');
  if (!fs.existsSync(exePath)) {
    return { ok: false, reason: 'gta_sa.exe tidak ditemukan di folder tersebut.' };
  }
  return await setRegValue('gta_sa_exe', exePath);
}

module.exports = {
  sanitizeNickname,
  detectSampRegistry,
  writePlayerName,
  writeGtaExePath
};