// v1.0.8: antrian server penuh, notifikasi favorit, mode aman, cek karantina, grafik riwayat, export/import
(function () {
  if (!window.fanAPI) return;
  const api = window.fanAPI;
  const full = (q) => Boolean(q && q.online && Number(q.maxPlayers) > 0 && Number(q.players) >= Number(q.maxPlayers));
  const ask = (srv) => Promise.resolve(api.queryServer(srv.ip, srv.port, {})).catch(() => null);
  const nameOf = (srv, q) => (q && q.hostname) || srv.hostname || `${srv.ip}:${srv.port}`;
  const notify = (title, body) => {
    try { new Notification(title, { body }); } catch {}
  };

  // ---------- Antrian ----------
  let queue = null;

  function leaveQueue() {
    if (queue) clearTimeout(queue.timer);
    queue = null;
    $('modal-queue').classList.add('hidden');
  }

  window.fanQueue = async function (srv, proceed) {
    leaveQueue();
    if (!full(state.liveMap[srvKey(srv)])) return proceed();
    const mine = (queue = { timer: null, tries: 0 });
    $('modal-queue').classList.remove('hidden');
    $('queue-text').textContent = 'Memeriksa slot...';
    $('btn-queue-cancel').onclick = leaveQueue;
    $('btn-queue-force').onclick = () => { leaveQueue(); proceed(); };

    const poll = async () => {
      const q = await ask(srv);
      if (queue !== mine) return;
      if (q && q.online && !full(q)) {
        state.liveMap[srvKey(srv)] = q;
        leaveQueue();
        notify('Slot tersedia!', `Masuk ke ${nameOf(srv, q)}...`);
        return proceed();
      }
      mine.tries++;
      $('queue-text').textContent = q && q.online
        ? `${nameOf(srv, q)} — ${q.players}/${q.maxPlayers} pemain. Cek ulang tiap 5 detik (percobaan ${mine.tries}). Biarkan launcher terbuka.`
        : `Server belum merespons, mencoba lagi (percobaan ${mine.tries}).`;
      mine.timer = setTimeout(poll, 5000);
    };
    poll();
  };

  // ---------- Notifikasi favorit ----------
  // 'ready' = online & ada slot. Notifikasi hanya saat berubah dari tidak siap -> siap.
  const ready = {};
  const misses = {};

  window.fanWatch = function (srv, q) {
    const k = srvKey(srv);
    const now = Boolean(q && q.online && !full(q));
    if (!now && !full(q) && (misses[k] = (misses[k] || 0) + 1) < 2) return; // satu paket UDP hilang bukan berarti offline
    if (now) misses[k] = 0;
    const before = ready[k];
    ready[k] = now;
    const favorite = state.servers.some((s) => srvKey(s) === k && s.isFavorite !== false);
    if (before === false && now && favorite && state.config.notifyFavorites !== false) {
      notify('Server favorit siap', `${nameOf(srv, q)} — ${q.players}/${q.maxPlayers} pemain`);
    }
  };

  setInterval(async () => {
    if (state.config.notifyFavorites === false || state.isRefreshing) return;
    for (const srv of state.servers.filter((s) => s.isFavorite !== false).slice(0, 20)) {
      const q = await ask(srv);
      if (q) window.fanWatch(srv, q);
    }
  }, 60000);

  // ---------- Toggle tersimpan ----------
  const save = async (patch) => {
    Object.assign(state.config, patch);
    const res = await api.saveConfig(patch).catch(() => null);
    if (res && res.config) state.config = res.config;
  };
  const syncToggles = () => {
    $('chk-safe-mode').checked = Boolean(state.config.safeMode);
    $('chk-notify-fav').checked = state.config.notifyFavorites !== false;
  };
  $('chk-safe-mode').onchange = (e) => save({ safeMode: e.target.checked });
  $('chk-notify-fav').onchange = (e) => save({ notifyFavorites: e.target.checked });
  const cfgTimer = setInterval(() => {
    if (!state.version) return; // menunggu init selesai
    clearInterval(cfgTimer);
    syncToggles();
  }, 200);

  // ---------- Cek karantina otomatis ----------
  async function autoCheck() {
    const res = await api.autoCheckFiles?.().catch(() => null);
    if (!res || !res.ok) return;
    const bad = res.problems || [];
    $('mod-alert').classList.toggle('hidden', !bad.length);
    if (bad.length) {
      $('mod-alert-text').textContent = `${bad.length} file mod hilang/berubah: ${bad.slice(0, 3).map((p) => p.file).join(', ')}${bad.length > 3 ? ', ...' : ''}. Bisa jadi dikarantina antivirus — cek Windows Security > Riwayat Perlindungan.`;
    }
  }
  setTimeout(autoCheck, 6000);
  api.onGtaExited?.(() => setTimeout(autoCheck, 8000));
  $('btn-mod-alert-close').onclick = () => $('mod-alert').classList.add('hidden');
  $('btn-mod-alert-fix').onclick = () => {
    $('mod-alert').classList.add('hidden');
    switchTab('settings');
    $('btn-tools-check').click();
    $('btn-tools-check').scrollIntoView({ block: 'center' });
  };

  // ---------- Grafik riwayat ----------
  const fmt = (sec) => {
    const m = Math.round(sec / 60);
    return m >= 60 ? `${Math.floor(m / 60)}j ${m % 60}m` : `${m}m`;
  };
  const dayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

  async function renderStats() {
    const res = await api.listPlaytime().catch(() => null);
    const items = (res && res.items) || [];
    const body = $('stats-body');
    if (!items.length) {
      body.innerHTML = '<div class="glass-panel card-pad tools-desc">Belum ada data. Mainkan server dari launcher, durasinya akan muncul di sini.</div>';
      return;
    }
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - (6 - i));
      return { key: dayKey(d), label: d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric' }), sec: 0 };
    });
    const servers = {};
    let total = 0;
    for (const it of items) {
      total += it.durationSec;
      const day = days.find((d) => d.key === dayKey(new Date(it.at)));
      if (day) day.sec += it.durationSec;
      const s = (servers[it.key] ||= { name: it.name, sec: 0 });
      s.sec += it.durationSec;
    }
    const maxDay = Math.max(1, ...days.map((d) => d.sec));
    const top = Object.values(servers).sort((a, b) => b.sec - a.sec).slice(0, 8);
    body.innerHTML = `
      <div class="glass-panel card-pad">
        <div class="tools-title">7 hari terakhir</div>
        <div class="bar-chart">${days.map((d) => `
          <div class="bar-col" title="${escapeHtml(d.label)}: ${fmt(d.sec)}">
            <span class="bar-val">${d.sec ? fmt(d.sec) : ''}</span>
            <div class="bar" style="height:${Math.round((d.sec / maxDay) * 120)}px"></div>
            <span class="bar-label">${escapeHtml(d.label)}</span>
          </div>`).join('')}
        </div>
      </div>
      <div class="glass-panel card-pad">
        <div class="tools-title">Per server — total ${fmt(total)}</div>
        ${top.map((s) => `
          <div class="hbar-row">
            <span class="hbar-name">${escapeHtml(s.name)}</span>
            <div class="hbar"><i style="width:${Math.max(2, Math.round((s.sec / top[0].sec) * 100))}%"></i></div>
            <span class="hbar-val">${fmt(s.sec)}</span>
          </div>`).join('')}
      </div>`;
  }
  document.querySelector('[data-tab="stats"]').addEventListener('click', renderStats);
  api.onGtaExited?.(() => setTimeout(renderStats, 500));
  $('btn-stats-clear').onclick = async () => {
    if (!window.confirm('Hapus semua riwayat durasi main?')) return;
    await api.clearPlaytime();
    renderStats();
  };

  // ---------- Panel update launcher ----------
  const mb = (n) => (n / 1048576).toFixed(1);
  let later = false;

  function showUpdate(u) {
    if (!u || !u.status) return;
    const panel = $('update-panel');
    const done = u.status === 'downloaded';
    const loading = u.status === 'available' || u.status === 'downloading';
    if (u.status === 'error') {
      // hanya ditampilkan kalau unduhan sedang berjalan
      if (!panel.classList.contains('hidden')) $('up-meta').textContent = 'Unduhan gagal. Dicoba lagi saat launcher dibuka ulang.';
      return;
    }
    if (!done && !loading) return;
    const pct = done ? 100 : Math.max(0, Math.min(100, u.percent || 0));
    panel.classList.remove('hidden');
    $('up-title').textContent = done ? `Update v${u.version || ''} siap dipasang` : `Mengunduh update v${u.version || ''}`;
    $('up-pct').textContent = `${pct}%`;
    $('up-bar').style.width = `${pct}%`;
    $('up-meta').textContent = done
      ? (later ? 'Terpasang saat launcher ditutup.' : 'Restart untuk memasang.')
      : (u.total ? `${mb(u.transferred)} / ${mb(u.total)} MB • ${mb(u.bytesPerSecond)} MB/s` : 'Menyiapkan unduhan...');
    $('up-restart').classList.toggle('hidden', !done);
    $('up-later').classList.toggle('hidden', !done || later);
  }

  api.onUpdateStatus?.(showUpdate);
  api.lastUpdateStatus?.().then(showUpdate).catch(() => {});
  $('up-later').onclick = () => {
    later = true;
    $('up-later').classList.add('hidden');
    $('up-meta').textContent = 'Terpasang saat launcher ditutup.';
  };
  $('up-restart').onclick = async () => {
    const res = await api.installUpdate();
    if (res && !res.ok) toast(res.error, 'err');
  };

  // ---------- Export / Import ----------
  $('btn-settings-export').onclick = async () => {
    const res = await api.exportSettings().catch((e) => ({ ok: false, error: e.message }));
    if (res.ok) toast(`Setelan tersimpan (${res.iniCount} file .ini).`, 'ok');
    else if (!res.canceled) toast(res.error || 'Export gagal.', 'err');
  };
  $('btn-settings-import').onclick = async () => {
    if (!window.confirm('Import akan menimpa setelan launcher dan file .ini mod (yang lama dicadangkan .bak). Lanjut?')) return;
    const res = await api.importSettings().catch((e) => ({ ok: false, error: e.message }));
    if (res.ok) {
      toast(`Setelan diimport (${res.iniCount} file .ini). Memuat ulang...`, 'ok');
      setTimeout(() => location.reload(), 1200);
    } else if (!res.canceled) toast(res.error || 'Import gagal.', 'err');
  };
})();
