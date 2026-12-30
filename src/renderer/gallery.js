// Halaman Galeri
(() => {
  const grid = document.getElementById('gallery-grid');
  const box = document.getElementById('gallery-lightbox');
  if (!grid || !box) return;

  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  };

  async function load() {
    if (!grid.children.length) grid.replaceChildren(el('div', 'muted-sm', 'Memuat galeri...'));
    const res = await window.fanAPI.fetchGallery().catch(() => null);
    if (!res || !res.ok || !res.items.length) {
      grid.replaceChildren(el('div', 'muted-sm', res?.ok ? 'Belum ada foto.' : 'Galeri belum bisa dimuat.'));
      return;
    }
    grid.replaceChildren(...res.items.map((it) => {
      const card = el('article', 'gallery-card');
      const img = el('img');
      img.src = it.image;
      img.alt = it.title || '';
      img.loading = 'lazy';
      const body = el('div', 'gallery-body');
      body.append(
        el('div', 'gallery-title', it.title),
        el('p', '', it.caption),
        el('div', 'gallery-meta', [it.by, it.date].filter(Boolean).join(' • ')),
      );
      card.append(img, body);
      card.onclick = () => {
        box.querySelector('img').src = it.image;
        box.classList.remove('hidden');
      };
      return card;
    }));
  }

  box.onclick = () => box.classList.add('hidden');
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') box.classList.add('hidden'); });
  document.querySelector('.nav-link[data-tab="gallery"]').addEventListener('click', load);
  document.getElementById('btn-gallery-refresh').onclick = load;
})();
