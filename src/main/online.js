// Konten online: daftar server partner, banner pengumuman, dan status Discord
const net = require('net');
const os = require('os');
const path = require('path');

const key = (s) => `${String(s.ip).trim().toLowerCase()}:${Number(s.port)}`;
const DISCORD_LINK = /^https:\/\/(discord\.gg|discord\.com\/invite)\/[\w-]+\/?$/i;

function cleanPartners(raw) {
  return (Array.isArray(raw?.servers) ? raw.servers : []).slice(0, 10)
    .filter((s) => s && /^[\w-]{1,32}$/.test(s.id) && /^[a-z0-9.-]{3,253}$/i.test(s.ip)
      && Number.isInteger(s.port) && s.port > 0 && s.port < 65536)
    .map((s, i) => ({
      partnerId: s.id,
      ip: s.ip,
      port: s.port,
      hostname: String(s.name || s.id).slice(0, 80),
      partner: true,
      partnerBadge: 'PARTNER',
      partnerOrder: i + 1,
      discord: DISCORD_LINK.test(s.discord || '') ? s.discord : '',
      oldIps: Array.isArray(s.oldIps) ? s.oldIps.map(String) : [],
      autoIp: s.autoIp === true,
    }));
}

// pindahkan entri tersimpan ke alamat terbaru (password & setelan pemain tetap)
function applyPartners(servers, partners) {
  let list = [...servers];
  for (const p of partners) {
    if (p.autoIp) continue;
    const same = (s) => s.partnerId === p.partnerId || key(s) === key(p) || p.oldIps.includes(key(s));
    const at = list.findIndex(same);
    const found = list.filter(same);
    const prev = found.find((s) => s.password) || found[0];
    const entry = {
      isFavorite: true,
      password: '',
      ...prev,
      ip: p.ip,
      port: p.port,
      hostname: prev?.hostname || p.hostname,
      partner: true,
      partnerId: p.partnerId,
      partnerBadge: p.partnerBadge,
    };
    list = list.filter((s) => !same(s));
    list.splice(at < 0 ? list.length : at, 0, entry);
  }
  return list;
}

function frame(op, data) {
  const body = Buffer.from(JSON.stringify(data));
  const head = Buffer.alloc(8);
  head.writeInt32LE(op, 0);
  head.writeInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
}

const pipePath = (i) => (process.platform === 'win32'
  ? `\\\\?\\pipe\\discord-ipc-${i}`
  : path.join(process.env.XDG_RUNTIME_DIR || os.tmpdir(), `discord-ipc-${i}`));

module.exports = function registerOnline(ipcMain, { readJson, loadStore }) {
  let socket = null;
  let wanted = 0;

  async function load() {
    try {
      const raw = await readJson('partners.json');
      return { partners: cleanPartners(raw), discordAppId: String(raw.discordAppId || '') };
    } catch {
      return { partners: [], discordAppId: '' };
    }
  }

  function clearActivity() {
    wanted++;
    socket?.destroy(); // Discord menghapus status saat koneksi ditutup
    socket = null;
  }

  async function setActivity(serverName) {
    clearActivity();
    const mine = wanted;
    const { discordAppId } = await load();
    if (mine !== wanted || !/^\d{17,20}$/.test(discordAppId) || loadStore().discordPresence === false) return;
    const name = String(serverName || '').replace(/\[[^\]]*\]/g, '').split('|')[0].trim() || 'SA-MP';
    const activity = { details: name.slice(0, 100), state: 'Bermain lewat FanLauncher', timestamps: { start: Date.now() } };

    const connect = (i) => {
      if (i > 9 || mine !== wanted) return;
      const s = net.createConnection(pipePath(i));
      let connected = false;
      s.once('connect', () => {
        connected = true;
        socket = s;
        s.write(frame(0, { v: 1, client_id: discordAppId }));
        s.once('data', () => s.write(frame(1, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity }, nonce: String(Date.now()) })));
      });
      s.on('error', () => { if (!connected) connect(i + 1); });
    };
    connect(0);
  }

  ipcMain.handle('online:announcement', async () => {
    try {
      const a = await readJson('announcement.json');
      if (!a.active || !a.text) return null;
      return {
        id: String(a.id || a.text),
        text: String(a.text).slice(0, 300),
        url: /^https:\/\//i.test(a.url || '') ? a.url : '',
      };
    } catch {
      return null;
    }
  });

  return { load, applyPartners, setActivity, clearActivity };
};
module.exports.applyPartners = applyPartners;
module.exports.cleanPartners = cleanPartners;
