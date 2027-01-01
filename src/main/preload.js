const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('fanAPI', {
  // Window
  minimize: () => ipcRenderer.send('win-minimize'),
  maximize: () => ipcRenderer.send('win-maximize'),
  close: () => ipcRenderer.send('win-close'),
  onWindowState: (cb) => {
    if (typeof cb !== 'function') return () => {};
    const fn = (_e, data) => cb(data);
    ipcRenderer.on('window-state', fn);
    return () => ipcRenderer.removeListener('window-state', fn);
  },

  // Bootstrap & Config
  getBootstrap: () => ipcRenderer.invoke('get-bootstrap'),
  saveConfig: (patch) => ipcRenderer.invoke('save-config', patch),
  saveNickname: (nickname) => ipcRenderer.invoke('save-nickname', nickname),

  // Auto-Updater (GitHub Releases)
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  installUpdate: () => ipcRenderer.invoke('install-update'),
  onUpdateStatus: (cb) => {
    if (typeof cb !== 'function') return () => {};
    const fn = (_e, data) => cb(data);
    ipcRenderer.on('update-status', fn);
    return () => ipcRenderer.removeListener('update-status', fn);
  },

  // News Feed
  fetchNews: (opts = {}) => ipcRenderer.invoke('fetch-news', opts),

  // Files & Registry
  selectGtaFolder: () => ipcRenderer.invoke('select-gta-folder'),
  selectWallpaper: () => ipcRenderer.invoke('select-wallpaper'),
  resetWallpaper: () => ipcRenderer.invoke('reset-wallpaper'),
  detectRegistry: () => ipcRenderer.invoke('detect-registry'),
  scanGta: (customPath) => ipcRenderer.invoke('scan-gta', customPath),
  openFolder: (p) => ipcRenderer.invoke('open-folder', p),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),

  // Bundled Pack Installer (SA-MP, Voice Chat, ASI, CLEO, ModLoader)
  getPackInfo: () => ipcRenderer.invoke('get-pack-info'),
  installPack: (opts = {}) =>
    ipcRenderer.invoke('install-pack', typeof opts === 'string' ? { targetDir: opts } : opts),
  onInstallPackProgress: (cb) => {
    if (typeof cb !== 'function') return () => {};
    const fn = (_e, data) => cb(data);
    ipcRenderer.on('install-pack-progress', fn);
    return () => ipcRenderer.removeListener('install-pack-progress', fn);
  },

  // TenRP Pack Installer (assets/Tenpack)
  fetchCinematic: () => ipcRenderer.invoke('content:cinematic'),
  fetchEvents: () => ipcRenderer.invoke('content:events'),
  checkFiles: () => ipcRenderer.invoke('tools:check'),
  repairFiles: () => ipcRenderer.invoke('tools:repair'),
  collectLogs: () => ipcRenderer.invoke('tools:logs'),
  fetchGallery: () => ipcRenderer.invoke('gallery:fetch'),
  fanpackInfo: () => ipcRenderer.invoke('fanpack:info'),
  fanpackInstall: () => ipcRenderer.invoke('fanpack:install'),
  fanpackRemove: () => ipcRenderer.invoke('fanpack:remove'),
  modsProfiles: () => ipcRenderer.invoke('mods:profiles'),
  modsSaveProfile: (key) => ipcRenderer.invoke('mods:save-profile', key),
  modsDeleteProfile: (key) => ipcRenderer.invoke('mods:delete-profile', key),
  modsApplyProfile: (key) => ipcRenderer.invoke('mods:apply-profile', key),
  modsEnableAll: () => ipcRenderer.invoke('mods:enable-all'),
  modsList: () => ipcRenderer.invoke('mods:list'),
  modsToggle: (id, enabled) => ipcRenderer.invoke('mods:toggle', id, enabled),
  getTenrpPackInfo: () => ipcRenderer.invoke('tenrp:pack-info'),
  installTenrpPack: (opts = {}) =>
    ipcRenderer.invoke('tenrp:install-pack', typeof opts === 'string' ? { targetDir: opts } : opts),
  onInstallTenrpProgress: (cb) => {
    if (typeof cb !== 'function') return () => {};
    const fn = (_e, data) => cb(data);
    ipcRenderer.on('install-tenrp-pack-progress', fn);
    return () => ipcRenderer.removeListener('install-tenrp-pack-progress', fn);
  },

  // Servers & USERDATA.DAT
  importUserdata: () => ipcRenderer.invoke('import-userdata'),
  exportUserdata: () => ipcRenderer.invoke('export-userdata'),
  addServer: (entry) => ipcRenderer.invoke('add-server', entry),
  removeServer: (ip, port) => ipcRenderer.invoke('remove-server', { ip, port }),
  queryServer: (ip, port, opts = {}) => ipcRenderer.invoke('query-server', { ip, port, ...opts }),
  fetchServerImage: (ip, port, weburl = '') =>
    ipcRenderer.invoke('fetch-server-image', { ip, port, weburl }),
  onServerImageUpdated: (cb) => {
    if (typeof cb !== 'function') return () => {};
    const fn = (_e, data) => cb(data);
    ipcRenderer.on('server-image-updated', fn);
    return () => ipcRenderer.removeListener('server-image-updated', fn);
  },

  // Downloader
  startDownload: (opts) => ipcRenderer.invoke('start-download', opts),
  cancelDownload: () => ipcRenderer.invoke('cancel-download'),
  onDownloadProgress: (cb) => {
    if (typeof cb !== 'function') return () => {};
    const fn = (_e, data) => cb(data);
    ipcRenderer.on('download-progress', fn);
    return () => ipcRenderer.removeListener('download-progress', fn);
  },

  // v1.0.8
  fetchAnnouncement: () => ipcRenderer.invoke('online:announcement'),
  lastUpdateStatus: () => ipcRenderer.invoke('update:last'),
  autoCheckFiles: () => ipcRenderer.invoke('tools:autocheck'),
  listPlaytime: () => ipcRenderer.invoke('playtime:list'),
  clearPlaytime: () => ipcRenderer.invoke('playtime:clear'),
  exportSettings: () => ipcRenderer.invoke('settings:export'),
  importSettings: () => ipcRenderer.invoke('settings:import'),

  // Launch Game
  launchGame: (payload = {}) => ipcRenderer.invoke('launch-game', payload),
  cancelLaunch: () => ipcRenderer.invoke('cancel-launch'),
  onLaunchStatus: (cb) => {
    if (typeof cb !== 'function') return () => {};
    const fn = (_e, data) => cb(data);
    ipcRenderer.on('launch-status', fn);
    return () => ipcRenderer.removeListener('launch-status', fn);
  },
  onLaunchComplete: (cb) => {
    if (typeof cb !== 'function') return () => {};
    const fn = (_e, data) => cb(data);
    ipcRenderer.on('launch-complete', fn);
    return () => ipcRenderer.removeListener('launch-complete', fn);
  },
  onGtaExited: (cb) => {
    if (typeof cb !== 'function') return () => {};
    const fn = (_e, data) => cb(data);
    ipcRenderer.on('gta-exited', fn);
    return () => ipcRenderer.removeListener('gta-exited', fn);
  },
});