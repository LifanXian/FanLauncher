// Pengelola mod: nyalakan/matikan ASI dengan mengganti nama menjadi .asi.off (file tidak dihapus)
const fs = require('fs');
const path = require('path');

module.exports = function registerModManager(ipcMain, getGtaPath, isGtaRunning, storeFile) {
  const FOLDERS = ['', 'scripts'];
  const PATTERN = /\.asi(\.off)?$/i;

  async function list() {
    const gta = await getGtaPath();
    if (!gta || !fs.existsSync(path.join(gta, 'gta_sa.exe'))) return { ok: false, error: 'Folder GTA San Andreas belum valid.' };
    const mods = [];
    for (const folder of FOLDERS) {
      const dir = path.join(gta, folder);
      if (!fs.existsSync(dir)) continue;
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!e.isFile() || !PATTERN.test(e.name)) continue;
        const name = e.name.replace(/\.off$/i, '');
        mods.push({ id: path.posix.join(folder, name), name, folder, enabled: name === e.name });
      }
    }
    mods.sort((a, b) => a.name.localeCompare(b.name));
    return { ok: true, mods };
  }

  async function toggle(_event, id, enabled) {
    try {
      if (await isGtaRunning()) return { ok: false, error: 'Tutup GTA San Andreas terlebih dahulu.' };
      const state = await list();
      if (!state.ok) return state;
      // hanya file yang memang ada di daftar yang boleh diubah
      const mod = state.mods.find((m) => m.id === id);
      if (!mod) return { ok: false, error: 'Mod tidak ditemukan.' };
      if (mod.enabled === Boolean(enabled)) return { ok: true };
      const on = path.join(await getGtaPath(), mod.id);
      const [from, to] = enabled ? [`${on}.off`, on] : [on, `${on}.off`];
      if (fs.existsSync(to)) return { ok: false, error: `Sudah ada file ${path.basename(to)}. Periksa folder GTA.` };
      fs.renameSync(from, to);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  // profil per server: daftar mod yang dimatikan. "base" = susunan sebelum profil dipakai.
  function read() {
    try {
      const data = JSON.parse(fs.readFileSync(storeFile, 'utf8'));
      return { profiles: data.profiles || {}, base: data.base || null };
    } catch {
      return { profiles: {}, base: null };
    }
  }
  const write = (data) => fs.writeFileSync(storeFile, JSON.stringify(data, null, 2));

  async function setDisabled(disabled) {
    const state = await list();
    if (!state.ok) return state;
    const errors = [];
    for (const mod of state.mods) {
      const result = await toggle(null, mod.id, !disabled.includes(mod.id));
      if (!result.ok) errors.push(result.error);
    }
    return errors.length ? { ok: false, error: errors[0] } : { ok: true };
  }
  const disabledNow = async () => ((await list()).mods || []).filter((m) => !m.enabled).map((m) => m.id);

  ipcMain.handle('mods:save-profile', async (_e, key) => {
    const state = await list();
    if (!state.ok || !key) return { ok: false, error: state.error || 'Pilih server dulu.' };
    const data = read();
    data.profiles[String(key)] = await disabledNow();
    write(data);
    return { ok: true };
  });
  ipcMain.handle('mods:delete-profile', (_e, key) => {
    const data = read();
    delete data.profiles[String(key)];
    write(data);
    return { ok: true };
  });
  ipcMain.handle('mods:profiles', () => Object.keys(read().profiles));
  ipcMain.handle('mods:apply-profile', async (_e, key) => {
    const data = read();
    const profile = data.profiles[String(key)];
    if (!profile && !data.base) return { ok: true, applied: false };
    if (await isGtaRunning()) return { ok: true, applied: false };
    const base = data.base || (await disabledNow());
    const result = await setDisabled(profile || base);
    if (result.ok) write({ profiles: data.profiles, base: profile ? base : null });
    return { ...result, applied: result.ok };
  });
  ipcMain.handle('mods:enable-all', async () => {
    const result = await setDisabled([]);
    if (result.ok) write({ ...read(), base: null });
    return result;
  });

  ipcMain.handle('mods:list', list);
  // perubahan manual menjadi susunan dasar yang baru
  ipcMain.handle('mods:toggle', async (e, id, enabled) => {
    const result = await toggle(e, id, enabled);
    if (result.ok) {
      const data = read();
      if (data.base) write({ ...data, base: null });
    }
    return result;
  });
};
