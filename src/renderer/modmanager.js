// Kartu Pengelola Mod di halaman Files & Mods
(() => {
  const anchor = document.querySelector('.tenrp-pack-section');
  if (!anchor || !window.fanAPI?.modsList) return;
  const card = document.createElement('div');
  card.className = 'glass-panel card-pad';
  card.style.marginBottom = '16px';
  card.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px">
      <div><h3><i class="bi bi-toggles me-2"></i>Pengelola Mod</h3>
        <p class="mm-status">Matikan mod satu per satu untuk mencari penyebab crash. File tidak dihapus.</p></div>
      <button class="btn-glass-sm mm-refresh"><i class="bi bi-arrow-repeat me-1"></i>Muat ulang</button>
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:8px;margin:8px 0">
      <select class="text-input mm-server" style="flex:1;min-width:220px"></select>
      <button class="btn-crimson mm-save">Simpan profil server</button>
      <button class="btn-glass-sm mm-delete">Hapus profil</button>
      <button class="btn-glass-sm mm-all">Nyalakan semua</button>
    </div>
    <label style="display:flex;align-items:center;gap:8px;margin-bottom:8px">
      <input type="checkbox" class="mm-auto"> Pasang profil otomatis saat Connect (mati = mod kamu tidak disentuh)
    </label>
    <div class="mm-list"></div>`;
  anchor.before(card);
  const list = card.querySelector('.mm-list');
  const status = card.querySelector('.mm-status');
  list.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:6px;max-height:320px;overflow:auto';

  async function refresh(message) {
    const res = await window.fanAPI.modsList();
    list.replaceChildren();
    if (!res.ok) { status.textContent = res.error; return; }
    const off = res.mods.filter((m) => !m.enabled).length;
    status.textContent = message || `${res.mods.length} mod ASI, ${off} dimatikan. File tidak dihapus.`;
    for (const mod of res.mods) {
      const row = document.createElement('label');
      row.className = 'switch-row';
      // tiap mod dalam kotaknya sendiri, centang di depan nama
      row.style.cssText = 'display:flex;flex-direction:row-reverse;justify-content:flex-end;align-items:center;gap:8px;padding:6px 10px;margin:0;border:1px solid rgba(255,255,255,.08);border-radius:8px';
      const name = document.createElement('span');
      name.textContent = mod.folder ? `${mod.folder}/${mod.name}` : mod.name;
      name.style.opacity = mod.enabled ? '1' : '.5';
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = mod.enabled;
      box.onchange = async () => {
        box.disabled = true;
        const result = await window.fanAPI.modsToggle(mod.id, box.checked);
        await refresh(result.ok ? '' : result.error);
      };
      row.append(name, box);
      list.appendChild(row);
    }
  }
  const select = card.querySelector('.mm-server');
  // bawaan mati: launcher tidak mengubah mod pemain tanpa diminta
  const auto = card.querySelector('.mm-auto');
  try { auto.checked = localStorage.getItem('modAutoProfile') === '1'; } catch {}
  auto.onchange = () => { try { localStorage.setItem('modAutoProfile', auto.checked ? '1' : '0'); } catch {} };
  async function servers() {
    const saved = await window.fanAPI.modsProfiles();
    const chosen = select.value;
    select.replaceChildren(new Option('Pilih server favorit...', ''));
    for (const s of state.servers) {
      const key = `${s.ip}:${s.port}`;
      select.add(new Option(`${saved.includes(key) ? '★ ' : ''}${s.hostname || key}`, key));
    }
    select.value = chosen;
  }
  const act = async (action, done) => {
    const result = await action();
    await servers();
    await refresh(result.ok ? done : result.error);
  };
  select.onfocus = servers;
  card.querySelector('.mm-save').onclick = () => select.value
    ? act(() => window.fanAPI.modsSaveProfile(select.value), 'Profil tersimpan. Aktifkan pemasangan otomatis supaya dipakai saat Connect.')
    : refresh('Pilih server dulu.');
  card.querySelector('.mm-delete').onclick = () => select.value && act(() => window.fanAPI.modsDeleteProfile(select.value), 'Profil dihapus.');
  card.querySelector('.mm-all').onclick = () => confirm('Nyalakan semua mod, termasuk yang kamu matikan sendiri?') && act(() => window.fanAPI.modsEnableAll(), 'Semua mod dinyalakan.');

  // pasang profil tepat sebelum game dijalankan
  if (typeof startRealLoading === 'function') {
    const next = startRealLoading;
    let busy = false;
    startRealLoading = async function (nickname) {
      const pl = state.pendingLaunch;
      if (busy) return;
      busy = true;
      try {
        if (pl && auto.checked) {
          const result = await window.fanAPI.modsApplyProfile(`${pl.ip}:${pl.port}`);
          if (!result.ok) console.warn('Profil mod gagal:', result.error);
          else if (result.applied) refresh();
        }
      } catch (err) {
        console.warn('Profil mod gagal:', err.message);
      } finally {
        busy = false;
      }
      return next(nickname);
    };
  }

  card.querySelector('.mm-refresh').onclick = () => { servers(); refresh(); };
  servers();
  document.querySelectorAll('[data-tab="files"]').forEach((b) => b.addEventListener('click', () => refresh()));
  refresh();
})();
