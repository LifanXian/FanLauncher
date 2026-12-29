// Cinematic ala loading screen GTA sebelum masuk kota
(() => {
  const DELAY = 7000; // jeda sebelum game dijalankan
  const SCENE = 3400; // lama satu adegan, diulang terus
  if (typeof startRealLoading !== 'function') return;
  const realStart = startRealLoading;

  const style = document.createElement('style');
  style.textContent = `
  .cine{position:fixed;inset:0;z-index:99999;overflow:hidden;background:#12070f;color:#fff;transition:opacity .5s}
  .cine-scene{position:absolute;inset:0;opacity:0;transition:opacity .6s}
  .cine-scene.on{opacity:1}
  .cine-sky{position:absolute;inset:0}
  .cine-sun{position:absolute;width:52vh;height:52vh;border-radius:50%;background:#ffd23f;top:14vh}
  .cine-city{position:absolute;left:-5%;right:-5%;bottom:0;height:42%;display:flex;align-items:flex-end}
  .cine-city i{flex:1;background:#1a0a16;margin-right:3px}
  .cine-char{position:absolute;bottom:-22vh;height:108vh;filter:drop-shadow(18px 0 0 rgba(0,0,0,.35))}
  .on .cine-char{animation:cineChar ${SCENE + 700}ms ease-out both}
  .on .cine-city{animation:cineCity ${SCENE + 700}ms linear both}
  @keyframes cineChar{from{transform:translateX(6vw) scale(1.04)}to{transform:translateX(0) scale(1)}}
  @keyframes cineCity{from{transform:translateX(0)}to{transform:translateX(-3%)}}
  .cine-bar{position:absolute;left:0;right:0;height:8vh;background:#000}
  .cine-info{position:absolute;left:5vw;bottom:12vh;text-shadow:0 3px 0 #000}
  .cine-info h1{font:900 6vh/1 'Arial Black',sans-serif;text-transform:uppercase;max-width:60vw;margin:0 0 1vh}
  .cine-line{width:34vw;height:6px;background:rgba(0,0,0,.6);margin-top:2vh}
  .cine-line b{display:block;height:100%;width:0;background:#f0125a}
  .cine-cancel{position:absolute;right:3vw;bottom:1.8vh;background:none;border:1px solid #666;color:#ddd;padding:.3em 1.4em;border-radius:6px}`;
  document.head.appendChild(style);

  const scenes = [
    { sky: '#ff6a3d', chars: [['char1', 'right:8vw']], sun: 'right:6vw' },
    { sky: '#7b2a8f', chars: [['char2', 'right:6vw']], sun: 'right:14vw' },
    { sky: '#e0165c', chars: [['char1', 'right:24vw'], ['char2', 'right:1vw']], sun: 'right:12vw' },
  ];

  function build(serverName) {
    const root = document.createElement('div');
    root.className = 'cine';
    root.innerHTML = scenes.map((s) => `
      <div class="cine-scene">
        <div class="cine-sky" style="background:linear-gradient(170deg,${s.sky},#2a0d24 85%)"></div>
        <div class="cine-sun" style="${s.sun}"></div>
        <div class="cine-city">${Array.from({ length: 26 }, (_, i) => `<i style="height:${25 + ((i * 37) % 70)}%"></i>`).join('')}</div>
        ${s.chars.map(([file, at]) => `<img class="cine-char" style="${at}" src="../../assets/cinematic/${file}.webp" alt="">`).join('')}
      </div>`).join('') + `
      <div class="cine-bar" style="top:0"></div><div class="cine-bar" style="bottom:0"></div>
      <div class="cine-info"><h1></h1><div class="cine-status">Memasuki kota...</div><div class="cine-line"><b></b></div></div>
      <button class="cine-cancel">Batal</button>`;
    root.querySelector('h1').textContent = serverName;
    document.body.appendChild(root);
    return root;
  }

  let running = false;
  startRealLoading = async function (nickname) {
    const pl = state.pendingLaunch;
    if (!pl || running) return;
    running = true;
    const root = build(pl.hostname || 'FanLauncher');
    const list = [...root.querySelectorAll('.cine-scene')];
    let index = 0;
    list[0].classList.add('on');
    const loop = setInterval(() => {
      list[index].classList.remove('on');
      index = (index + 1) % list.length;
      list[index].classList.add('on');
    }, SCENE);
    const bar = root.querySelector('.cine-line b');
    bar.getBoundingClientRect();
    bar.style.transition = `width ${DELAY}ms linear`;
    bar.style.width = '100%';

    let launched = false;
    let cancelled = false;
    const close = () => {
      clearInterval(loop);
      root.style.opacity = '0';
      setTimeout(() => root.remove(), 500);
      running = false;
    };
    let wake;
    root.querySelector('.cine-cancel').onclick = async () => {
      cancelled = true;
      if (launched) await window.fanAPI.cancelLaunch().catch(() => {});
      else wake();
      close();
    };
    await new Promise((resolve) => { wake = resolve; setTimeout(resolve, DELAY); });
    if (cancelled) return;
    launched = true;
    root.querySelector('.cine-status').textContent = 'Menjalankan game...';
    try {
      await realStart(nickname);
    } finally {
      if (!cancelled) close();
    }
  };
})();
