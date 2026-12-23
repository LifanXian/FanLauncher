const fs = require('fs');
const path = require('path');

class LauncherStore {
  constructor(userDataDir, defaultServersPath) {
    this.dir = userDataDir;
    this.configFile = path.join(this.dir, 'config.json');
    this.serversFile = path.join(this.dir, 'servers.json');
    this.historyFile = path.join(this.dir, 'history.json');
    this.defaultServersPath = defaultServersPath;
    fs.mkdirSync(this.dir, { recursive: true });
    this.config = this._loadJson(this.configFile, this._defaultConfig());
    this.servers = this._loadJson(this.serversFile, null);
    this.history = this._loadJson(this.historyFile, []);
    if (!Array.isArray(this.servers)) {
      this.servers = this._loadJson(this.defaultServersPath, []);
      this._saveJson(this.serversFile, this.servers);
    }
  }

  _defaultConfig() {
    return {
      nickname: 'Fans_Corleon',
      gtaPath: '',
      launchMode: 'samp',
      customExe: 'samp.exe',
      customArgs: '-c -n {name} -h {ip} -p {port}',
      autoSyncUserdata: true,
      autoMinimizeOnGame: true,
      showCharacterSelect: true,
      wallpaperPath: '',
      modpackUrl: '',
      audioEnabled: false,
      audioVolume: 0.28,
      characterSlots: [
        { id: 'slot-1', name: 'Fans_Corleon', role: 'Utama / Sipil', active: true },
        { id: 'slot-2', name: '', role: 'Slot Kosong', active: false },
        { id: 'slot-3', name: '', role: 'Slot Kosong', active: false },
        { id: 'slot-4', name: '', role: 'Slot Kosong', active: false }
      ],
      firstRunDone: false
    };
  }

  _loadJson(file, fallback) {
    try {
      if (fs.existsSync(file)) {
        const raw = fs.readFileSync(file, 'utf8');
        return JSON.parse(raw);
      }
    } catch {}
    return fallback;
  }

  _saveJson(file, data) {
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, file);
  }

  getConfig() {
    return { ...this._defaultConfig(), ...this.config };
  }

  updateConfig(patch) {
    this.config = { ...this._defaultConfig(), ...this.config, ...patch };
    this._saveJson(this.configFile, this.config);
    return this.getConfig();
  }

  getServers() {
    return Array.isArray(this.servers) ? this.servers : [];
  }

  setServers(list) {
    this.servers = Array.isArray(list) ? list : [];
    this._saveJson(this.serversFile, this.servers);
    return this.servers;
  }

  upsertServer(entry) {
    const key = `${String(entry.ip).trim().toLowerCase()}:${Number(entry.port)}`;
    const list = this.getServers();
    const idx = list.findIndex((s) => `${String(s.ip).trim().toLowerCase()}:${Number(s.port)}` === key);
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...entry };
    } else {
      list.unshift({
        ip: String(entry.ip).trim(),
        port: Number(entry.port),
        hostname: entry.hostname || `${entry.ip}:${entry.port}`,
        password: entry.password || '',
        isFavorite: entry.isFavorite !== false,
        addedAt: Date.now()
      });
    }
    this.setServers(list);
    return list;
  }

  removeServer(ip, port) {
    const key = `${String(ip).trim().toLowerCase()}:${Number(port)}`;
    const next = this.getServers().filter((s) => `${String(s.ip).trim().toLowerCase()}:${Number(s.port)}` !== key);
    this.setServers(next);
    return next;
  }

  getHistory() {
    return Array.isArray(this.history) ? this.history : [];
  }

  recordHistory(server, nickname) {
    const key = `${String(server.ip).trim().toLowerCase()}:${Number(server.port)}`;
    const filtered = this.getHistory().filter((h) => `${String(h.ip).trim().toLowerCase()}:${Number(h.port)}` !== key);
    filtered.unshift({
      ip: server.ip,
      port: Number(server.port),
      hostname: server.hostname || `${server.ip}:${server.port}`,
      lastNickname: nickname || this.config.nickname,
      lastPlayedAt: Date.now()
    });
    this.history = filtered.slice(0, 30);
    this._saveJson(this.historyFile, this.history);
    return this.history;
  }
}

module.exports = { LauncherStore };