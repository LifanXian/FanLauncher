// Cinematic ala loading screen GTA sebelum masuk kota
(() => {
  // nilai bawaan; bisa diubah admin lewat data/cinematic.json
  let DELAY = 12000;
  let HOLD = 4000; // tetap tampil setelah game dibuka, baru memudar
  const FADE = 1500;
  let SCENE = 2500;
  let MUSIC = '../../assets/cinematic/intro.m4a';
  if (typeof startRealLoading !== 'function') return;
  const realStart = startRealLoading;

  const style = document.createElement('style');
  style.textContent = `
  .cine{position:fixed;inset:0;z-index:99999;overflow:hidden;background:#12070f;color:#fff;transition:opacity ${FADE}ms ease}
  .cine-scene{position:absolute;inset:0;opacity:0;transition:opacity .6s}
  .cine-scene.on{opacity:1}
  .cine-bg{position:absolute;inset:0;width:100%;height:100%}
  .cine-fx{position:absolute;inset:0;background:radial-gradient(ellipse at 65% 45%,transparent 45%,rgba(0,0,0,.65))}
  .on .cine-bg .far{animation:cineFar 5000ms linear both}
  .on .cine-bg .near{animation:cineNear 5000ms linear both}
  @keyframes cineFar{from{transform:translateX(0)}to{transform:translateX(-18px)}}
  @keyframes cineNear{from{transform:translateX(0)}to{transform:translateX(-50px)}}
  .cine-char{position:absolute;bottom:9vh;height:82vh;filter:drop-shadow(18px 0 0 rgba(0,0,0,.35))}
  .on .cine-char{animation:cineChar 5000ms ease-out both}
  .cine-name{position:absolute;left:5vw;top:15vh;max-width:52vw;z-index:1;text-shadow:0 3px 0 #000}
  .cine-name small{display:inline-block;background:#f0125a;padding:.3em .9em;border-radius:4px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;text-shadow:none}
  .cine-name strong{display:block;font:900 7vh/1.1 'Arial Black',sans-serif;text-transform:uppercase;margin-top:1vh}
  .cine-name.gold small{background:linear-gradient(90deg,#ffd23f,#ff9f1c);color:#1a0a16}
  .cine-name.gold strong{color:#ffd23f}
  @keyframes cineChar{from{transform:translateX(6vw) scale(1.04)}to{transform:translateX(0) scale(1)}}
  .cine-bar{position:absolute;left:0;right:0;height:8vh;background:#000}
  .cine-info{position:absolute;left:5vw;bottom:12vh;text-shadow:0 3px 0 #000}
  .cine-info h1{font:900 6vh/1 'Arial Black',sans-serif;text-transform:uppercase;max-width:60vw;margin:0 0 1vh}
  .cine-line{width:34vw;height:6px;background:rgba(0,0,0,.6);margin-top:2vh}
  .cine-line b{display:block;height:100%;width:0;background:#f0125a}
  .cine-photo-bg{position:absolute;inset:-5%;width:110%;height:110%;object-fit:cover;filter:blur(26px) brightness(.45) saturate(1.3)}
  .cine-photo-bg ~ .cine-name{max-width:40vw}
  .cine-photo{position:absolute;right:6vw;top:10vh;height:80vh;max-width:56vw;object-fit:contain;border-radius:14px;filter:drop-shadow(0 18px 40px rgba(0,0,0,.6))}
  .on .cine-photo{animation:cinePhoto 5000ms ease-out both}
  @keyframes cinePhoto{from{transform:translateX(40px) scale(.97)}to{transform:none}}
  .cine-actions{position:absolute;right:2.5vw;bottom:.9vh;display:flex;gap:10px;align-items:center;font-size:13px}
  .cine-actions button{border:0;color:#fff;cursor:pointer;transition:transform .15s,background .2s,box-shadow .2s}
  .cine-actions button:hover{transform:translateY(-1px)}
  .cine-sound{display:flex;align-items:center;gap:8px;height:38px;padding:0 16px 0 6px;border-radius:999px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.16)}
  .cine-mute{width:28px;height:28px;border-radius:50%;background:transparent;font-size:16px}
  .cine-volume{-webkit-appearance:none;appearance:none;width:96px;height:5px;border-radius:9px;background:linear-gradient(90deg,#f0125a var(--v,80%),rgba(255,255,255,.22) var(--v,80%));cursor:pointer}
  .cine-volume::-webkit-slider-thumb{-webkit-appearance:none;width:13px;height:13px;border-radius:50%;background:#fff;box-shadow:0 0 0 4px rgba(240,18,90,.35)}
  .cine-skip{display:flex;align-items:center;gap:8px;height:38px;padding:0 20px;border-radius:999px;font-weight:700;background:linear-gradient(90deg,#f0125a,#ff6a3d);box-shadow:0 4px 18px rgba(240,18,90,.45)}
  .cine-skip b{min-width:2.2em;padding:1px 6px;border-radius:999px;background:rgba(0,0,0,.28);font-size:11px}
  .cine-skip b:empty{display:none}
  /* layar penuh tanpa bar hitam, tombol transparan */
  .cine-scene{transition:opacity 1.2s ease}
  .cine-scene .cine-name{opacity:0;transition:opacity .25s}
  .cine-scene.on .cine-name{opacity:1;transition:opacity .6s .9s}
  .cine::after{content:'';position:absolute;left:0;right:0;bottom:0;height:45vh;background:linear-gradient(transparent,rgba(0,0,0,.75));pointer-events:none}
  .cine-photo{right:0;top:0;width:52vw;max-width:none;height:100%;object-fit:cover;object-position:50% 12%;border-radius:0;filter:none;-webkit-mask-image:linear-gradient(90deg,transparent,#000 38%)}
  .on .cine-photo{animation:cinePhoto 5000ms ease-out both}
  @keyframes cinePhoto{from{transform:scale(1.09)}to{transform:scale(1.02)}}
  .cine-info{z-index:2;bottom:13vh}
  .cine-actions{position:static}
  .cine-actions button{background:none;box-shadow:none}
  .cine-sound{position:absolute;z-index:3;left:5vw;bottom:4vh;height:auto;padding:0;gap:10px;background:none;border:0;opacity:.8}
  .cine-mute{width:24px;height:24px;padding:0;font-size:18px}
  .cine-volume{width:120px;height:3px;background:linear-gradient(90deg,#fff var(--v,80%),rgba(255,255,255,.25) var(--v,80%))}
  .cine-volume::-webkit-slider-thumb{width:11px;height:11px;box-shadow:none}
  .cine-percent{font-style:normal;font-size:11px;opacity:.7;min-width:3em}
  .cine-skip{position:absolute;z-index:3;right:3.5vw;bottom:3.2vh;padding:0;font-size:18px;opacity:.75}
  .cine-skip:hover{opacity:1}
  .cine-arrows i{display:inline-block;margin-right:-3px;animation:cineArrow 1.2s infinite}
  .cine-arrows i:nth-child(2){animation-delay:.2s}
  .cine-arrows i:nth-child(3){animation-delay:.4s}
  @keyframes cineArrow{0%,100%{opacity:.25}50%{opacity:1}}
  .cine-skip b{background:none;font-weight:400;opacity:.65}
  .cine-cancel{position:absolute;z-index:3;right:2.5vw;top:4vh;width:38px;height:38px;border-radius:50%;opacity:.55}
  .cine-cancel:hover{opacity:1;background:#c81e3c}`;
  document.head.appendChild(style);

  let scenes = [
    { sky: ['#2b1055', '#ff5e62', '#ffc15e'], sun: [1150, 520], far: '#6b2456', near: '#1c0a1f',
      img: '../../assets/cinematic/keluarga.webp', at: 'right:6vw', tag: 'Warga Kota', name: 'Fans Corleon & Rachel Ayubbi' },
    { sky: ['#050a24', '#1d2b64', '#7b4397'], sun: [1300, 200], far: '#1b1f4a', near: '#07081a', night: true,
      img: '../../assets/cinematic/fanscorleon.webp', at: 'right:12vw', tag: 'Drip Boy', name: 'Fans Corleon' },
    { sky: ['#3a0d3f', '#e0165c', '#ff9a44'], sun: [1050, 560], far: '#7a1747', near: '#190716',
      img: '../../assets/cinematic/rachel.webp', at: 'right:14vw', tag: 'Warga Kota', name: 'Rachel Ayubbi' },
    { sky: ['#04122e', '#0b3d91', '#3fa9f5'], sun: [1200, 240], far: '#10326b', near: '#050d22', night: true,
      img: '../../assets/cinematic/exclusive.webp', at: 'right:12vw', tag: 'Exclusive Partnership', name: '60s BLOCC', gold: true },
  ];

  const themes = Object.fromEntries(['senja', 'malam', 'sunset', 'biru'].map((name, i) => [name, scenes[i]]));
  const clamp = (v, min, max, fallback) => (Number.isFinite(+v) ? Math.min(max, Math.max(min, +v)) : fallback);
  const esc = (v) => String(v || '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

  async function loadConfig() {
    const res = await window.fanAPI.fetchCinematic?.().catch(() => null);
    if (!res?.ok) return;
    DELAY = clamp(res.duration, 3, 30, 12) * 1000;
    HOLD = clamp(res.hold, 0, 10, 4) * 1000;
    MUSIC = res.music || MUSIC;
    scenes = res.scenes.map((s) => ({
      ...(themes[s.theme] || themes.senja),
      img: s.image, tag: s.tag, name: s.name, gold: Boolean(s.gold), at: 'right:10vw', photo: s.layout === 'photo',
    }));
    SCENE = DELAY / scenes.length;
    scenes.forEach((s) => { new Image().src = s.img; });
  }
  loadConfig();

  // Background vektor: langit, matahari/bulan, gedung dua lapis, jalan, pohon palem
  function background(s, n) {
    let seed = 7 + n * 13;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

    const towers = (color, min, max, light) => {
      let out = '';
      for (let x = -20; x < 1700;) {
        const w = 60 + rnd() * 80;
        const h = min + rnd() * (max - min);
        const top = 760 - h;
        out += `<rect x="${x}" y="${top}" width="${w}" height="${h}" fill="${color}"/>`;
        if (rnd() > 0.6) out += `<rect x="${x + w / 2}" y="${top - 30}" width="4" height="30" fill="${color}"/>`;
        for (let wy = top + 14; wy < 740; wy += 22) {
          for (let wx = x + 10; wx < x + w - 14; wx += 18) {
            if (rnd() < light) out += `<rect x="${wx}" y="${wy}" width="7" height="10" fill="#ffd98a" opacity="${(0.35 + rnd() * 0.55).toFixed(2)}"/>`;
          }
        }
        x += w + 4;
      }
      return out;
    };

    const palm = (x, h) => {
      const y = 790 - h;
      const leaves = [[-130, 30], [-105, -45], [-35, -80], [55, -72], [115, -30], [125, 45]]
        .map(([dx, dy]) => `<path d="M${x} ${y} q${dx * 0.55} ${dy - 45} ${dx} ${dy} q${-dx * 0.55} ${-35} ${-dx} ${-dy}z"/>`).join('');
      return `<g fill="#0c0410"><path d="M${x - 9} 800 q22 ${-h * 0.5} 6 ${-h - 10} l10 0 q10 ${h * 0.5} 6 ${h + 10}z"/>${leaves}</g>`;
    };

    const stars = s.night
      ? Array.from({ length: 90 }, () => `<circle cx="${rnd() * 1600}" cy="${rnd() * 450}" r="${(0.6 + rnd() * 1.6).toFixed(1)}" fill="#fff" opacity="${(0.3 + rnd() * 0.7).toFixed(2)}"/>`).join('')
      : '';
    const [sx, sy] = s.sun;
    const lines = Array.from({ length: 10 }, (_, i) => `<rect x="${i * 190}" y="836" width="90" height="7" fill="#ffd23f" opacity=".75"/>`).join('');

    return `<svg class="cine-bg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="sky${n}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="${s.sky[0]}"/><stop offset=".55" stop-color="${s.sky[1]}"/><stop offset=".85" stop-color="${s.sky[2]}"/>
        </linearGradient>
        <radialGradient id="glow${n}">
          <stop offset="0" stop-color="#fff6d5" stop-opacity=".9"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="1600" height="900" fill="url(#sky${n})"/>
      ${stars}
      <circle cx="${sx}" cy="${sy}" r="${s.night ? 160 : 330}" fill="url(#glow${n})"/>
      <circle cx="${sx}" cy="${sy}" r="${s.night ? 60 : 140}" fill="${s.night ? '#f4f1ff' : '#ffd86b'}"/>
      <g class="far">${towers(s.far, 120, 380, 0.08)}</g>
      <g class="near">${towers(s.near, 70, 260, s.night ? 0.3 : 0.15)}</g>
      <rect y="760" width="1600" height="140" fill="#14101a"/>
      <rect y="760" width="1600" height="6" fill="#f0125a" opacity=".7"/>
      ${lines}
      ${palm(110, 520)}${palm(270, 380)}${palm(1530, 560)}
    </svg>`;
  }

  function build(serverName) {
    const root = document.createElement('div');
    root.className = 'cine';
    root.innerHTML = scenes.map((s, n) => `
      <div class="cine-scene">
        ${background(s, n)}
        <div class="cine-fx"></div>
        ${s.photo
          ? `<img class="cine-photo-bg" src="${esc(s.img)}" alt=""><div class="cine-fx"></div><img class="cine-photo" src="${esc(s.img)}" alt="">`
          : `<img class="cine-char" style="${s.at}" src="${esc(s.img)}" alt="">`}
        <div class="cine-name${s.gold ? ' gold' : ''}"><small>${esc(s.tag)}</small><strong>${esc(s.name)}</strong></div>
      </div>`).join('') + `
      <div class="cine-info"><h1></h1><div class="cine-status">Memasuki kota...</div><div class="cine-line"><b></b></div></div>
      <div class="cine-actions">
        <div class="cine-sound">
          <button class="cine-mute" aria-label="Matikan lagu"><i class="bi bi-volume-up-fill"></i></button>
          <input class="cine-volume" type="range" min="0" max="100" aria-label="Volume lagu intro">
          <em class="cine-percent"></em>
        </div>
        <button class="cine-skip">Lewati <span class="cine-arrows"><i class="bi bi-chevron-right"></i><i class="bi bi-chevron-right"></i><i class="bi bi-chevron-right"></i></span><b class="cine-left"></b></button>
        <button class="cine-cancel" aria-label="Batal masuk"><i class="bi bi-x-lg"></i></button>
      </div>`;
    root.querySelector('h1').textContent =
      serverName.replace(/\[[^\]]*\]/g, '').split('|')[0].trim() || serverName;
    document.body.appendChild(root);
    return root;
  }

  // pilihan di Settings: cinematic singkat
  const isShort = () => { try { return localStorage.getItem('cineShort') === '1'; } catch { return false; } };
  const shortBox = document.getElementById('set-cine-short');
  if (shortBox) {
    shortBox.checked = isShort();
    shortBox.onchange = () => { try { localStorage.setItem('cineShort', shortBox.checked ? '1' : '0'); } catch {} };
  }

  let running = false;
  startRealLoading = async function (nickname) {
    const pl = state.pendingLaunch;
    if (!pl || running) return;
    running = true;
    const root = build(pl.hostname || 'FanLauncher');
    let list = [...root.querySelectorAll('.cine-scene')];
    const short = isShort();
    if (short && list.length > 2) { // pilih dua foto acak, sisanya dibuang
      const keep = [...list].sort(() => Math.random() - 0.5).slice(0, 2);
      list.filter((el) => !keep.includes(el)).forEach((el) => el.remove());
      list = keep;
    }
    let index = 0;
    list[0].classList.add('on');
    const PER_FOTO = 3500;
    const total = short ? list.length * PER_FOTO : Math.max(DELAY, list.length * PER_FOTO);
    const loop = setInterval(() => {
      if (index >= list.length - 1) return; // berhenti di foto terakhir
      list[index].classList.remove('on');
      index += 1;
      list[index].classList.add('on');
    }, total / list.length);
    const bar = root.querySelector('.cine-line b');
    bar.getBoundingClientRect();
    bar.style.transition = `width ${total}ms linear`;
    bar.style.width = '100%';

    // lagu intro, mengecil di detik terakhir sebelum game dibuka
    const music = new Audio(MUSIC);
    // volume pilihan pemain diingat, 0 = lagu dimatikan
    let saved = 80;
    try { saved = clamp(localStorage.getItem('cineVolume') ?? 80, 0, 100, 80); } catch {}
    const slider = root.querySelector('.cine-volume');
    slider.value = saved;
    music.volume = saved / 100;
    const muteBtn = root.querySelector('.cine-mute');
    const paint = () => {
      const v = Number(slider.value);
      music.volume = v / 100;
      slider.style.setProperty('--v', `${v}%`);
      root.querySelector('.cine-percent').textContent = `${v}%`;
      muteBtn.firstElementChild.className = `bi bi-volume-${v === 0 ? 'mute' : v < 50 ? 'down' : 'up'}-fill`;
    };
    const remember = () => { try { localStorage.setItem('cineVolume', slider.value); } catch {} };
    let beforeMute = saved || 80;
    slider.oninput = () => { paint(); remember(); };
    muteBtn.onclick = () => {
      if (Number(slider.value)) { beforeMute = slider.value; slider.value = 0; } else slider.value = beforeMute;
      paint(); remember();
    };
    paint();

    // hitung mundur di tombol Lewati
    const leftLabel = root.querySelector('.cine-left');
    const endsAt = Date.now() + total;
    const showLeft = () => {
      const sec = Math.ceil((endsAt - Date.now()) / 1000);
      leftLabel.textContent = sec > 0 ? `${sec}s` : '';
    };
    showLeft();
    const counter = setInterval(showLeft, 250);
    music.play().catch((e) => console.warn('Lagu intro gagal diputar:', e.message));
    let fader;
    const stopMusic = () => {
      if (fader) return;
      fader = setInterval(() => {
        music.volume = Math.max(0, music.volume - 0.08);
        if (music.volume <= 0) { clearInterval(fader); music.pause(); }
      }, 100);
    };

    let launched = false;
    let cancelled = false;
    const close = () => {
      clearInterval(loop);
      clearInterval(counter);
      stopMusic();
      root.style.opacity = '0';
      root.style.pointerEvents = 'none';
      setTimeout(() => root.remove(), FADE);
      running = false;
    };
    let wake;
    let skipped = false;
    let endHold = () => {};
    root.querySelector('.cine-skip').onclick = () => {
      skipped = true;
      if (launched) endHold();
      else wake();
    };
    root.querySelector('.cine-cancel').onclick = async () => {
      cancelled = true;
      if (launched) await window.fanAPI.cancelLaunch().catch(() => {});
      else wake();
      close();
    };
    await new Promise((resolve) => { wake = resolve; setTimeout(resolve, total); });
    if (cancelled) return;
    launched = true;
    root.querySelector('.cine-status').textContent = 'Menjalankan game...';
    try {
      const launching = realStart(nickname);
      stopAmbientAudio(); // supaya tidak menimpa lagu intro
      await launching;
      const failed = $('load-title').textContent === 'Gagal Membuka Game';
      if (!cancelled && !failed && !skipped) {
        await new Promise((resolve) => { endHold = resolve; setTimeout(resolve, HOLD); });
      }
    } finally {
      if (!cancelled) close();
      loadConfig(); // ambil konten terbaru untuk berikutnya
    }
  };
})();
