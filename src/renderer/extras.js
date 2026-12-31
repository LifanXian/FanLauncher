// Event hitung mundur, cek & perbaiki file, kirim log
(() => {
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  };

  // ---------- Event kota ----------
  const list = document.getElementById('feed-updates-list');
  let card;
  let events = [];

  function tick() {
    const now = Date.now();
    const next = events
      .map((e) => ({ ...e, at: Date.parse(e.start) }))
      .filter((e) => e.at + (Number(e.durationHours) || 2) * 3600000 > now)
      .sort((a, b) => a.at - b.at)[0];
    if (!next) {
      card?.remove();
      card = null;
      return;
    }
    if (!card) {
      card = el('article', 'update-card event-card');
      card.append(el('div', 'update-title'), el('p'), el('div', 'event-count'));
      list.prepend(card);
    }
    const s = Math.max(0, Math.floor((next.at - now) / 1000));
    const pad = (n) => String(n).padStart(2, '0');
    card.children[0].textContent = `📅 ${next.title}`;
    card.children[1].textContent = next.description || '';
    card.children[2].textContent = s
      ? `${Math.floor(s / 86400)} hari ${pad(Math.floor(s / 3600) % 24)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`
      : 'SEDANG BERLANGSUNG';
  }

  async function loadEvents() {
    const res = await window.fanAPI.fetchEvents().catch(() => null);
    if (res?.ok) events = res.items.filter((e) => e && !Number.isNaN(Date.parse(e.start)));
    tick();
  }
  loadEvents();
  setInterval(tick, 1000);
  setInterval(loadEvents, 5 * 60 * 1000);

  // ---------- Perawatan ----------
  const output = document.getElementById('tools-output');
  const repairBtn = document.getElementById('btn-tools-repair');
  const show = (res, repaired) => {
    repairBtn.classList.add('hidden');
    if (!res?.ok) { output.textContent = res?.error || 'Gagal.'; return; }
    if (!res.problems.length) { output.textContent = `Aman, ${res.total} file mod sesuai.`; return; }
    const rows = res.problems.map((p) => `• ${p.file} (${p.status})`).join('\n');
    output.textContent = `${repaired ? 'Sudah diperbaiki' : 'Ditemukan masalah'}:\n${rows}`;
    if (!repaired) repairBtn.classList.remove('hidden');
  };
  const busy = (btn, job) => async () => {
    btn.disabled = true;
    output.textContent = 'Memproses...';
    try { await job(); } catch { output.textContent = 'Gagal.'; }
    btn.disabled = false;
  };
  const checkBtn = document.getElementById('btn-tools-check');
  const logBtn = document.getElementById('btn-tools-logs');
  checkBtn.onclick = busy(checkBtn, async () => show(await window.fanAPI.checkFiles()));
  repairBtn.onclick = busy(repairBtn, async () => {
    if (!window.confirm('Pasang ulang file di atas? File yang berbeda dibackup sebagai .bak')) { output.textContent = 'Dibatalkan.'; return; }
    show(await window.fanAPI.repairFiles(), true);
  });
  logBtn.onclick = busy(logBtn, async () => {
    const res = await window.fanAPI.collectLogs();
    output.textContent = res?.ok
      ? `Tersimpan di Desktop:\n${res.path}\nKirim file itu ke admin lewat Discord.`
      : res?.error || 'Gagal.';
  });
})();
