// Banner pengumuman, popup "Apa yang baru", dan toggle status Discord
(function () {
  const api = window.fanAPI;
  if (!api) return;

  const dismissed = new Set();
  async function loadAnnouncement() {
    const a = await api.fetchAnnouncement?.().catch(() => null);
    const show = Boolean(a && !dismissed.has(a.id));
    $('announce').classList.toggle('hidden', !show);
    if (!show) return;
    $('announce-text').textContent = a.text;
    $('announce-link').classList.toggle('hidden', !a.url);
    $('announce-link').dataset.externalUrl = a.url;
    $('announce-close').onclick = () => {
      dismissed.add(a.id);
      $('announce').classList.add('hidden');
    };
  }
  loadAnnouncement();
  setInterval(loadAnnouncement, 5 * 60000);

  const NEWS = [
    'Influencer baru: Trizanami, plus kategori Influencer di News',
    'Mode Aman untuk masuk tanpa mod tambahan',
    'Antrian otomatis kalau server penuh',
    'Notifikasi server favorit & cek file otomatis',
    'Grafik Riwayat Main',
    'Export / import setelan',
    'Panel update dengan persentase unduhan',
    'Cinematic baru & navbar yang lebih rapi',
  ];
  const timer = setInterval(() => {
    if (!state.version) return; // menunggu init selesai
    clearInterval(timer);
    $('chk-discord').checked = state.config.discordPresence !== false;
    if (state.config.lastSeenVersion === state.version) return;
    $('wn-title').textContent = `Apa yang baru di v${state.version}`;
    $('wn-list').innerHTML = NEWS.map((n) => `<li>${escapeHtml(n)}</li>`).join('');
    $('modal-whatsnew').classList.remove('hidden');
  }, 300);

  const save = async (patch) => {
    Object.assign(state.config, patch);
    await api.saveConfig(patch).catch(() => {});
  };
  $('wn-ok').onclick = () => {
    $('modal-whatsnew').classList.add('hidden');
    save({ lastSeenVersion: state.version });
  };
  $('chk-discord').onchange = (e) => save({ discordPresence: e.target.checked });
})();
