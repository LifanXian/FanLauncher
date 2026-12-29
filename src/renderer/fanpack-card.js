// Kartu FanClient di halaman Mods
(() => {
  const anchor = document.querySelector('.tenrp-pack-section');
  if (!anchor || !window.fanAPI) return;
  const card = document.createElement('div');
  card.className = 'glass-panel card-pad tenrp-pack-section';
  card.innerHTML = `
    <div class="tenrp-pack-header">
      <div class="tenrp-pack-title-wrap">
        <div style="display:flex;flex:none"><svg viewBox="0 0 48 48" width="44" height="44" aria-label="FanClient"><rect width="48" height="48" rx="10" fill="#f0125a"/><path d="M13 11h23l-2 7H21v4h11l-2 7h-9v8h-8z" fill="#fff"/></svg></div>
        <div><div class="tenrp-pack-badges"><span id="fanpack-badge" class="tenrp-status-pill is-pending">Memeriksa</span></div><h3>FanClient HUD</h3><p id="fanpack-status">Memeriksa...</p></div>
      </div>
      <div class="tenrp-pack-actions">
        <button id="fanpack-check" class="btn-glass-sm"><i class="bi bi-arrow-repeat me-1"></i>Cek File</button>
        <button id="fanpack-remove" class="btn-glass-sm">Hapus</button>
        <button id="fanpack-install" class="btn-crimson"><i class="bi bi-download me-1"></i>Pasang FanClient</button>
      </div>
    </div>`;
  anchor.before(card);

  const status = card.querySelector('#fanpack-status');
  const install = card.querySelector('#fanpack-install');
  const remove = card.querySelector('#fanpack-remove');

  async function refresh(message) {
    const s = await window.fanAPI.fanpackInfo();
    install.disabled = !s.available || !s.gtaOk;
    remove.disabled = !s.gtaOk || !s.present;
    const badge = card.querySelector('#fanpack-badge');
    badge.textContent = s.installed ? 'Sudah terpasang' : s.present ? 'Perlu diperbarui' : 'Belum terpasang';
    badge.className = 'tenrp-status-pill ' + (s.installed ? 'is-installed' : 'is-pending');
    status.textContent = message || (!s.available ? 'Paket belum ada di launcher.'
      : !s.gtaOk ? 'Pilih folder GTA San Andreas dulu.'
      : s.installed ? 'Sudah terpasang. Tekan F7 di game untuk menampilkan atau menyembunyikan HUD.'
      : `HUD dan speedometer, ${s.files.length} file. Cek dulu apakah server mengizinkan mod.`);
  }

  async function run(action, done) {
    install.disabled = remove.disabled = true;
    const result = await action();
    await refresh(result.ok ? done : result.error);
  }
  card.querySelector('#fanpack-check').onclick = () => refresh();
  install.onclick = () => run(window.fanAPI.fanpackInstall, 'FanClient terpasang.');
  remove.onclick = () => run(window.fanAPI.fanpackRemove, 'FanClient dihapus.');
  anchor.ownerDocument.addEventListener('click', (e) => { if (!card.contains(e.target)) refresh(); });
  refresh();
})();
