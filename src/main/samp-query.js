const dgram = require('dgram');
const dns = require('dns').promises;

function decodeText(buf) {
  try {
    return new TextDecoder('windows-1252', { fatal: false }).decode(buf);
  } catch {
    return buf.toString('latin1');
  }
}

function buildPacket(ipOctets, port, opcode, extraBytes = null) {
  const extraLen = extraBytes ? extraBytes.length : 0;
  const pkt = Buffer.alloc(11 + extraLen);
  pkt.write('SAMP', 0, 'ascii');
  pkt[4] = ipOctets[0];
  pkt[5] = ipOctets[1];
  pkt[6] = ipOctets[2];
  pkt[7] = ipOctets[3];
  pkt.writeUInt16LE(port & 0xffff, 8);
  pkt[10] = opcode.charCodeAt(0);
  if (extraBytes) {
    extraBytes.copy(pkt, 11);
  }
  return pkt;
}

async function resolveIPv4(host) {
  const trimmed = String(host || '').trim();
  const ipv4Match = trimmed.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1).map((n) => Number(n));
    if (octets.every((n) => n >= 0 && n <= 255)) {
      return { ip: trimmed, octets };
    }
  }
  const looked = await dns.lookup(trimmed, { family: 4 });
  const octets = looked.address.split('.').map(Number);
  return { ip: looked.address, octets };
}

function udpRequest(resolvedIp, octets, port, opcode, timeoutMs = 2800, extraBytes = null) {
  return new Promise((resolve, reject) => {
    const socket = dgram.createSocket('udp4');
    let done = false;

    const cleanup = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { socket.close(); } catch {}
    };

    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('TIMEOUT'));
    }, timeoutMs);

    const startTime = Date.now();
    const packet = buildPacket(octets, port, opcode, extraBytes);

    socket.on('error', (err) => {
      cleanup();
      reject(err);
    });

    socket.on('message', (msg) => {
      if (msg.length < 11) return;
      if (msg.subarray(0, 4).toString('ascii') !== 'SAMP') return;
      if (msg[10] !== opcode.charCodeAt(0)) return;
      const rtt = Math.max(1, Date.now() - startTime);
      cleanup();
      resolve({ msg, rtt });
    });

    socket.send(packet, port, resolvedIp, (err) => {
      if (err) {
        cleanup();
        reject(err);
      }
    });
  });
}

function parseInfo(msg) {
  if (msg.length < 19) return null;
  let offset = 11;
  const passworded = msg.readUInt8(offset) === 1;
  offset += 1;
  const players = msg.readUInt16LE(offset);
  offset += 2;
  const maxPlayers = msg.readUInt16LE(offset);
  offset += 2;

  const readLen32Str = () => {
    if (offset + 4 > msg.length) return '';
    const len = msg.readUInt32LE(offset);
    offset += 4;
    if (len > 1024 || offset + len > msg.length) return '';
    const str = decodeText(msg.subarray(offset, offset + len));
    offset += len;
    return str;
  };

  const hostname = readLen32Str();
  const gamemode = readLen32Str();
  const language = readLen32Str();

  return { passworded, players, maxPlayers, hostname, gamemode, language };
}

function parseRules(msg) {
  const rules = {};
  if (msg.length < 13) return rules;
  let offset = 11;
  const count = msg.readUInt16LE(offset);
  offset += 2;

  for (let i = 0; i < count && i < 64; i++) {
    if (offset >= msg.length) break;
    const keyLen = msg.readUInt8(offset);
    offset += 1;
    if (offset + keyLen > msg.length) break;
    const key = decodeText(msg.subarray(offset, offset + keyLen));
    offset += keyLen;

    if (offset >= msg.length) break;
    const valLen = msg.readUInt8(offset);
    offset += 1;
    if (offset + valLen > msg.length) break;
    const val = decodeText(msg.subarray(offset, offset + valLen));
    offset += valLen;

    if (key) rules[key] = val;
  }
  return rules;
}

function parseDetailedPlayers(msg) {
  const list = [];
  if (msg.length < 13) return list;
  let offset = 11;
  const count = msg.readUInt16LE(offset);
  offset += 2;

  for (let i = 0; i < count && i < 100; i++) {
    if (offset + 2 > msg.length) break;
    const id = msg.readUInt8(offset);
    offset += 1;
    const nameLen = msg.readUInt8(offset);
    offset += 1;
    if (offset + nameLen + 8 > msg.length) break;
    const name = decodeText(msg.subarray(offset, offset + nameLen));
    offset += nameLen;
    const score = msg.readInt32LE(offset);
    offset += 4;
    const ping = msg.readUInt32LE(offset);
    offset += 4;
    list.push({ id, name, score, ping });
  }
  return list;
}

async function queryServer(host, port, options = {}) {
  const numericPort = Number(port);
  if (!host || !Number.isInteger(numericPort) || numericPort < 1 || numericPort > 65535) {
    return { online: false, error: 'Alamat IP/Port tidak valid.' };
  }

  let resolved;
  try {
    resolved = await resolveIPv4(host);
  } catch (err) {
    return { online: false, error: `DNS gagal: ${err.code || err.message}` };
  }

  const timeoutMs = options.timeoutMs || 2800;
  try {
    const infoRes = await udpRequest(resolved.ip, resolved.octets, numericPort, 'i', timeoutMs);
    const info = parseInfo(infoRes.msg);
    if (!info) {
      return { online: false, error: 'Respons info server tidak valid.' };
    }

    let ping = infoRes.rtt;
    if (options.precisePing !== false) {
      try {
        const pingPayload = Buffer.from([0x46, 0x41, 0x4e, 0x53]); // "FANS"
        const pRes = await udpRequest(resolved.ip, resolved.octets, numericPort, 'p', Math.min(timeoutMs, 1800), pingPayload);
        ping = pRes.rtt;
      } catch {
        // Keep RTT from 'i' packet if 'p' filtered
      }
    }

    const result = {
      online: true,
      ip: host,
      resolvedIp: resolved.ip,
      port: numericPort,
      ping,
      passworded: info.passworded,
      players: info.players,
      maxPlayers: info.maxPlayers,
      hostname: info.hostname || `${host}:${numericPort}`,
      gamemode: info.gamemode || '-',
      language: info.language || '-',
      queriedAt: Date.now()
    };

    if (options.includeRules) {
      try {
        const rRes = await udpRequest(resolved.ip, resolved.octets, numericPort, 'r', 2200);
        result.rules = parseRules(rRes.msg);
      } catch {
        result.rules = {};
      }
    }

    if (options.includePlayers) {
      if (info.players > 100) {
        result.playerList = [];
        result.playersHiddenReason = 'Protokol SA-MP menyembunyikan daftar pemain saat server > 100 pemain.';
      } else if (info.players === 0) {
        result.playerList = [];
      } else {
        try {
          const dRes = await udpRequest(resolved.ip, resolved.octets, numericPort, 'd', 2200);
          result.playerList = parseDetailedPlayers(dRes.msg);
        } catch {
          result.playerList = [];
          result.playersHiddenReason = 'Daftar pemain tidak dikirim oleh server.';
        }
      }
    }

    return result;
  } catch (err) {
    return {
      online: false,
      ip: host,
      port: numericPort,
      ping: null,
      error: err.message === 'TIMEOUT' ? 'Offline / Timeout' : err.message,
      queriedAt: Date.now()
    };
  }
}

module.exports = {
  queryServer
};