const fs = require('fs');
const os = require('os');
const path = require('path');

function getCandidatePaths() {
  const home = os.homedir();
  const rel = path.join('GTA San Andreas User Files', 'SAMP', 'USERDATA.DAT');
  const candidates = [
    path.join(home, 'Documents', rel)
  ];
  if (process.env.OneDrive) {
    candidates.push(path.join(process.env.OneDrive, 'Documents', rel));
  }
  if (process.env.OneDriveConsumer) {
    candidates.push(path.join(process.env.OneDriveConsumer, 'Documents', rel));
  }
  candidates.push(path.join(home, 'OneDrive', 'Documents', rel));
  return [...new Set(candidates)];
}

function findUserdataPath() {
  const candidates = getCandidatePaths();
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      return p;
    }
  }
  return candidates[0];
}

function decodeText(buf) {
  try {
    return new TextDecoder('windows-1252', { fatal: false }).decode(buf);
  } catch {
    return buf.toString('latin1');
  }
}

function encodeText(str) {
  // Safe single-byte ASCII/Latin1 encoding compatible with SA-MP 0.3.7 USERDATA.DAT
  const clean = String(str || '');
  return Buffer.from(clean, 'latin1');
}

function readUserdata(customPath) {
  const filePath = customPath || findUserdataPath();
  if (!fs.existsSync(filePath)) {
    return { exists: false, filePath, servers: [], size: 0 };
  }

  try {
    const buf = fs.readFileSync(filePath);
    if (buf.length < 12) {
      return { exists: true, filePath, servers: [], size: buf.length, error: 'File USERDATA.DAT terlalu kecil.' };
    }
    const magic = buf.subarray(0, 4).toString('ascii');
    if (magic !== 'SAMP') {
      return { exists: true, filePath, servers: [], size: buf.length, error: 'Header file bukan format SAMP.' };
    }
    const version = buf.readUInt32LE(4);
    if (version !== 1) {
      return { exists: true, filePath, servers: [], size: buf.length, error: `Versi USERDATA.DAT tidak didukung (${version}).` };
    }
    const count = buf.readUInt32LE(8);
    if (count > 2000) {
      return { exists: true, filePath, servers: [], size: buf.length, error: `Jumlah server tidak wajar (${count}).` };
    }

    let offset = 12;
    const servers = [];

    const readStr = () => {
      if (offset + 4 > buf.length) return null;
      const len = buf.readUInt32LE(offset);
      offset += 4;
      if (len > 4096 || offset + len > buf.length) return null;
      const val = decodeText(buf.subarray(offset, offset + len));
      offset += len;
      return val;
    };

    for (let i = 0; i < count; i++) {
      const ip = readStr();
      if (ip === null || offset + 4 > buf.length) break;
      const port = buf.readUInt32LE(offset);
      offset += 4;
      const hostname = readStr();
      const password = readStr();
      const rcon = readStr();
      if (hostname === null || password === null || rcon === null) break;

      if (ip && port > 0 && port <= 65535) {
        servers.push({
          ip: ip.trim(),
          port,
          hostname: hostname || `${ip}:${port}`,
          password: password || '',
          rcon: rcon || '',
          isFavorite: true,
          source: 'userdata'
        });
      }
    }

    return { exists: true, filePath, servers, size: buf.length, version };
  } catch (err) {
    return { exists: true, filePath, servers: [], size: 0, error: err.message };
  }
}

function writeUserdata(servers, customPath) {
  const filePath = customPath || findUserdataPath();
  try {
    const dir = path.dirname(filePath);
    fs.mkdirSync(dir, { recursive: true });

    // Auto backup original file before overwriting
    if (fs.existsSync(filePath)) {
      const bakPath = `${filePath}.fanlauncher.bak`;
      if (!fs.existsSync(bakPath)) {
        fs.copyFileSync(filePath, bakPath);
      }
    }

    const parts = [];
    const header = Buffer.alloc(12);
    header.write('SAMP', 0, 'ascii');
    header.writeUInt32LE(1, 4);
    const valid = (servers || []).filter((s) => s && s.ip && Number(s.port) > 0 && Number(s.port) <= 65535);
    header.writeUInt32LE(valid.length, 8);
    parts.push(header);

    const pushStr = (val) => {
      const b = encodeText(val || '');
      const lenBuf = Buffer.alloc(4);
      lenBuf.writeUInt32LE(b.length, 0);
      parts.push(lenBuf, b);
    };

    for (const s of valid) {
      pushStr(String(s.ip).trim());
      const portBuf = Buffer.alloc(4);
      portBuf.writeUInt32LE(Number(s.port) & 0xffff, 0);
      parts.push(portBuf);
      pushStr(s.hostname || `${s.ip}:${s.port}`);
      pushStr(s.password || '');
      pushStr(s.rcon || '');
    }

    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, Buffer.concat(parts));
    fs.renameSync(tmpPath, filePath);

    return { ok: true, filePath, count: valid.length };
  } catch (err) {
    return { ok: false, filePath, error: err.message };
  }
}

module.exports = {
  findUserdataPath,
  readUserdata,
  writeUserdata
};