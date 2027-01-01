/* FanLauncher — Bilingual Support (ID / EN) */
(function () {
  const LANG_KEY = 'fanlauncher_lang';

  const DICT = {
    id: {
      nav: {
        home: 'Beranda',
        servers: 'Server',
        news: 'Berita',
        forum: 'Forum',
        files: 'File & Mod',
        settings: 'Pengaturan'
      },
      html: {
        'btn-home-refresh': '<i class="bi bi-arrow-clockwise me-1"></i>Refresh live ping',
        'btn-hero-connect': '<i class="bi bi-play-fill me-1"></i>Connect',
        'btn-hero-inspect': '<i class="bi bi-info-circle me-1"></i>Detail Server',
        'btn-srv-add': '<i class="bi bi-plus-lg me-1"></i>Tambah Server',
        'btn-srv-refresh': '<i class="bi bi-arrow-clockwise me-1"></i>Refresh Semua',
        'btn-news-refresh': '<i class="bi bi-arrow-clockwise me-1"></i>Muat Ulang',
        'btn-news-youtube': '<i class="bi bi-youtube me-1"></i>Buka YouTube',
        'btn-forum-refresh': '<i class="bi bi-arrow-clockwise me-1"></i>Muat Ulang',
        'btn-forum-new': '<i class="bi bi-plus-lg me-1"></i>Buat Topik',
        'btn-files-detect': '<i class="bi bi-radar me-1"></i>Deteksi Registry',
        'btn-files-browse': '<i class="bi bi-folder-plus me-1"></i>Pilih Folder GTA',
        'btn-open-gta-folder': '<i class="bi bi-box-arrow-up-right me-1"></i>Buka Folder',
        'btn-rescan-gta': '<i class="bi bi-arrow-repeat me-1"></i>Scan Ulang',
        'btn-install-pack': '<i class="bi bi-magic me-1"></i>Pasang SA-MP &amp; Voice',
        'btn-start-dl': '<i class="bi bi-download me-1"></i>Mulai Unduh &amp; Pasang',
        'btn-save-settings': '<i class="bi bi-floppy-fill me-1"></i>Simpan Pengaturan',
        'btn-pick-wp': '<i class="bi bi-folder2-open me-1"></i>Pilih Wallpaper Lain',
        'btn-reset-wp': '<i class="bi bi-arrow-counterclockwise me-1"></i>Reset Default (GSF)',
        'btn-forum-cancel': 'Batal',
        'btn-forum-submit': '<i class="bi bi-send-fill me-1"></i>Posting Topik',
        'btn-add-cancel': 'Batal',
        'btn-add-save': '<i class="bi bi-check-lg me-1"></i>Tambahkan',
        'btn-nick-cancel': 'Tutup',
        'btn-nick-save': '<i class="bi bi-check-lg me-1"></i>Simpan &amp; Terapkan',
        'btn-import-userdata': '<i class="bi bi-download me-1"></i>Import',
        'btn-export-userdata': '<i class="bi bi-upload me-1"></i>Simpan ke SA-MP',
        'btn-detect-registry': '<i class="bi bi-radar me-1"></i>Deteksi Ulang'
      },
      selectors: {
        '#view-servers .panel-header h2': '<i class="bi bi-hdd-network-fill bi-glow-pink me-2"></i>Daftar Server SA-MP',
        '#view-servers .panel-header .sub': 'Query UDP langsung ke server SA-MP 0.3.7 / open.mp (ping, pemain, rules, & scoreboard real-time).',
        '#view-news .panel-header h2': '<i class="bi bi-newspaper bi-glow-pink me-2"></i>Berita &amp; Pengumuman',
        '#view-news .panel-header .sub': 'Info terbaru seputar server, rilis mod keren di YouTube FanStudio, update launcher, dan event komunitas.',
        '#view-forum .panel-header h2': '<i class="bi bi-chat-square-text-fill bi-glow-pink me-2"></i>Forum Komunitas',
        '#view-forum .panel-header .sub': 'Diskusi, tanya jawab, berbagi modpack, dan tanggapan langsung antar pemain FanStudio.',
        '#view-files .panel-header h2': '<i class="bi bi-folder2-open bi-glow-pink me-2"></i>File GTA &amp; Modpack Manager',
        '#view-files .panel-header .sub': 'Pasang paket bawaan SA-MP &amp; Voice Chat langsung ke folder GTA, cek integritas file, atau unduh modpack (.zip).',
        '#view-settings .panel-header h2': '<i class="bi bi-sliders bi-glow-pink me-2"></i>Pengaturan Launcher',
        '#view-settings .panel-header .sub': 'Konfigurasi tersimpan permanen di perangkat Anda dan disinkronkan ke Registry Windows SA-MP.',
        '[data-srv-tab="favorites"]': '<i class="bi bi-heart-fill me-1"></i>Favorit',
        '[data-srv-tab="history"]': '<i class="bi bi-clock-history me-1"></i>Riwayat',
        '[data-news-filter="all"]': '<i class="bi bi-grid-fill me-1"></i>Semua',
        '[data-news-filter="server"]': '<i class="bi bi-hdd-network-fill me-1"></i>Server',
        '[data-news-filter="browser"]': '<i class="bi bi-compass-fill me-1"></i>Browser',
        '[data-news-filter="youtube"]': '<i class="bi bi-youtube me-1"></i>Mod &amp; YouTube',
        '[data-news-filter="launcher"]': '<i class="bi bi-rocket-takeoff-fill me-1"></i>Launcher',
        '[data-news-filter="event"]': '<i class="bi bi-megaphone-fill me-1"></i>Event',
        '[data-news-filter="influencer"]': '<i class="bi bi-stars me-1"></i>Influencer',
        '#forum-tabs [data-cat="trending"]': '<i class="bi bi-fire me-1"></i>Trending Forum',
        '#forum-tabs [data-cat="modpack"]': '<i class="bi bi-box-seam-fill me-1"></i>Forum Modpack',
        '#forum-tabs [data-cat="umum"]': '<i class="bi bi-chat-dots-fill me-1"></i>Diskusi Umum',
        '[data-i18n="lbl_lang"]': 'Bahasa Launcher / Language',
        '#view-settings .settings-grid > div:first-child h3': '<i class="bi bi-person-gear me-2 text-info"></i>Identitas &amp; Launch',
        '#view-settings .settings-grid > div:last-child h3': '<i class="bi bi-image-fill me-2 text-warning"></i>Tampilan Wallpaper',
        '#view-settings .settings-grid > div:last-child > p.muted-sm': 'Gunakan gambar malam Grove Street Families bawaan atau pilih wallpaper pilihan Anda sendiri (.jpg / .png / .webp).',
        '#set-launch-mode option[value="samp"]': 'Otomatis (Direct Inject samp.dll / fallback samp.exe)',
        '#set-launch-mode option[value="custom"]': 'Kustom (Custom Executable / Injector Arguments)',
        '.about-card .muted-sm:nth-of-type(1)': 'Versi 1.0.8 • Dibuat oleh FanStudio',
        '.about-card .muted-sm:nth-of-type(2)': 'Mendukung SA-MP 0.3.7 &amp; open.mp di Windows 10/11 (64-bit).'
      },
      placeholders: {
        'srv-search': 'Cari nama server, IP, gamemode, atau bahasa...',
        'news-search': 'Cari berita, mod, atau pengumuman...',
        'forum-search': 'Cari topik, modpack, atau pembuat...',
        'forum-new-title': 'Contoh: Rekomendasi Modpack Low PC Anti Lag 2026',
        'forum-new-body': 'Tulis penjelasan, pertanyaan, atau link modpack kamu di sini...'
      },
      switches: [
        'Tampilkan pilih Slot Karakter saat masuk kota (gaya RP)',
        'Sinkronkan otomatis daftar Favorit ke USERDATA.DAT',
        'Minimize launcher otomatis saat gta_sa.exe terbuka',
        'Aktifkan musik ambient otomatis saat launcher dibuka'
      ],
      settingsLabels: {
        nick: 'Nickname SA-MP Aktif (Max 24 karakter, tanpa spasi)',
        mode: 'Mode Launch',
        customExe: 'Nama / Path Executable Kustom',
        customArgs: 'Template Argumen ({ip}, {port}, {name}, {pass})',
        vol: 'Volume Musik Ambient'
      }
    },
    en: {
      nav: {
        home: 'Home',
        servers: 'Servers',
        news: 'News',
        forum: 'Forum',
        files: 'Files & Mods',
        settings: 'Settings'
      },
      html: {
        'btn-home-refresh': '<i class="bi bi-arrow-clockwise me-1"></i>Refresh live ping',
        'btn-hero-connect': '<i class="bi bi-play-fill me-1"></i>Connect',
        'btn-hero-inspect': '<i class="bi bi-info-circle me-1"></i>Server Details',
        'btn-srv-add': '<i class="bi bi-plus-lg me-1"></i>Add Server',
        'btn-srv-refresh': '<i class="bi bi-arrow-clockwise me-1"></i>Refresh All',
        'btn-news-refresh': '<i class="bi bi-arrow-clockwise me-1"></i>Reload',
        'btn-news-youtube': '<i class="bi bi-youtube me-1"></i>Open YouTube',
        'btn-forum-refresh': '<i class="bi bi-arrow-clockwise me-1"></i>Reload',
        'btn-forum-new': '<i class="bi bi-plus-lg me-1"></i>New Topic',
        'btn-files-detect': '<i class="bi bi-radar me-1"></i>Detect Registry',
        'btn-files-browse': '<i class="bi bi-folder-plus me-1"></i>Select GTA Folder',
        'btn-open-gta-folder': '<i class="bi bi-box-arrow-up-right me-1"></i>Open Folder',
        'btn-rescan-gta': '<i class="bi bi-arrow-repeat me-1"></i>Rescan',
        'btn-install-pack': '<i class="bi bi-magic me-1"></i>Install SA-MP &amp; Voice',
        'btn-start-dl': '<i class="bi bi-download me-1"></i>Download &amp; Install',
        'btn-save-settings': '<i class="bi bi-floppy-fill me-1"></i>Save Settings',
        'btn-pick-wp': '<i class="bi bi-folder2-open me-1"></i>Choose Wallpaper',
        'btn-reset-wp': '<i class="bi bi-arrow-counterclockwise me-1"></i>Reset Default (GSF)',
        'btn-forum-cancel': 'Cancel',
        'btn-forum-submit': '<i class="bi bi-send-fill me-1"></i>Post Topic',
        'btn-add-cancel': 'Cancel',
        'btn-add-save': '<i class="bi bi-check-lg me-1"></i>Add',
        'btn-nick-cancel': 'Close',
        'btn-nick-save': '<i class="bi bi-check-lg me-1"></i>Save &amp; Apply',
        'btn-import-userdata': '<i class="bi bi-download me-1"></i>Import',
        'btn-export-userdata': '<i class="bi bi-upload me-1"></i>Save to SA-MP',
        'btn-detect-registry': '<i class="bi bi-radar me-1"></i>Detect Again'
      },
      selectors: {
        '#view-servers .panel-header h2': '<i class="bi bi-hdd-network-fill bi-glow-pink me-2"></i>SA-MP Server List',
        '#view-servers .panel-header .sub': 'Direct UDP query to SA-MP 0.3.7 / open.mp servers (real-time ping, players, rules & scoreboard).',
        '#view-news .panel-header h2': '<i class="bi bi-newspaper bi-glow-pink me-2"></i>News &amp; Announcements',
        '#view-news .panel-header .sub': 'Latest updates on servers, FanStudio YouTube mod releases, launcher updates, and community events.',
        '#view-forum .panel-header h2': '<i class="bi bi-chat-square-text-fill bi-glow-pink me-2"></i>Community Forum',
        '#view-forum .panel-header .sub': 'Discussions, Q&amp;A, modpack sharing, and direct chat among FanStudio players.',
        '#view-files .panel-header h2': '<i class="bi bi-folder2-open bi-glow-pink me-2"></i>GTA Files &amp; Modpack Manager',
        '#view-files .panel-header .sub': 'Install bundled SA-MP &amp; Voice Chat directly into your GTA folder, verify files, or download modpacks (.zip).',
        '#view-settings .panel-header h2': '<i class="bi bi-sliders bi-glow-pink me-2"></i>Launcher Settings',
        '#view-settings .panel-header .sub': 'Settings are saved on your device and synced with the SA-MP Windows Registry.',
        '[data-srv-tab="favorites"]': '<i class="bi bi-heart-fill me-1"></i>Favorites',
        '[data-srv-tab="history"]': '<i class="bi bi-clock-history me-1"></i>History',
        '[data-news-filter="all"]': '<i class="bi bi-grid-fill me-1"></i>All',
        '[data-news-filter="server"]': '<i class="bi bi-hdd-network-fill me-1"></i>Server',
        '[data-news-filter="browser"]': '<i class="bi bi-compass-fill me-1"></i>Browser',
        '[data-news-filter="youtube"]': '<i class="bi bi-youtube me-1"></i>Mods &amp; YouTube',
        '[data-news-filter="launcher"]': '<i class="bi bi-rocket-takeoff-fill me-1"></i>Launcher',
        '[data-news-filter="event"]': '<i class="bi bi-megaphone-fill me-1"></i>Events',
        '[data-news-filter="influencer"]': '<i class="bi bi-stars me-1"></i>Influencer',
        '#forum-tabs [data-cat="trending"]': '<i class="bi bi-fire me-1"></i>Trending',
        '#forum-tabs [data-cat="modpack"]': '<i class="bi bi-box-seam-fill me-1"></i>Modpack Forum',
        '#forum-tabs [data-cat="umum"]': '<i class="bi bi-chat-dots-fill me-1"></i>General Discussion',
        '[data-i18n="lbl_lang"]': 'Launcher Language',
        '#view-settings .settings-grid > div:first-child h3': '<i class="bi bi-person-gear me-2 text-info"></i>Identity &amp; Launch',
        '#view-settings .settings-grid > div:last-child h3': '<i class="bi bi-image-fill me-2 text-warning"></i>Wallpaper Display',
        '#view-settings .settings-grid > div:last-child > p.muted-sm': 'Use the default Grove Street Families night image or choose your own wallpaper (.jpg / .png / .webp).',
        '#set-launch-mode option[value="samp"]': 'Automatic (Direct Inject samp.dll / fallback samp.exe)',
        '#set-launch-mode option[value="custom"]': 'Custom (Custom Executable / Injector Arguments)',
        '.about-card .muted-sm:nth-of-type(1)': 'Version 1.0.8 • Created by FanStudio',
        '.about-card .muted-sm:nth-of-type(2)': 'Supports SA-MP 0.3.7 &amp; open.mp on Windows 10/11 (64-bit).'
      },
      placeholders: {
        'srv-search': 'Search server name, IP, gamemode, or language...',
        'news-search': 'Search news, mods, or announcements...',
        'forum-search': 'Search topics, modpacks, or authors...',
        'forum-new-title': 'Example: Best Low PC Anti-Lag Modpack 2026',
        'forum-new-body': 'Write your explanation, question, or modpack link here...'
      },
      switches: [
        'Show Character Slot picker when joining (RP style)',
        'Auto-sync Favorites list with USERDATA.DAT',
        'Auto-minimize launcher when gta_sa.exe starts',
        'Enable ambient music automatically on launch'
      ],
      settingsLabels: {
        nick: 'Active SA-MP Nickname (Max 24 chars, no spaces)',
        mode: 'Launch Mode',
        customExe: 'Custom Executable Name / Path',
        customArgs: 'Argument Template ({ip}, {port}, {name}, {pass})',
        vol: 'Ambient Music Volume'
      }
    }
  };

  function applyLanguage(lang) {
    const code = lang === 'en' ? 'en' : 'id';
    const t = DICT[code];
    document.documentElement.lang = code;
    localStorage.setItem(LANG_KEY, code);

    // Navbar (preserve icons)
    document.querySelectorAll('.topnav .nav-link[data-tab]').forEach((btn) => {
      const icon = btn.querySelector('i');
      const label = t.nav[btn.dataset.tab];
      if (label && icon) {
        btn.innerHTML = '';
        btn.appendChild(icon);
        btn.appendChild(document.createTextNode(label));
      }
    });

    // Buttons by ID
    Object.entries(t.html).forEach(([id, html]) => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = html;
    });

    // Headings, tabs & Settings card labels by selector
    Object.entries(t.selectors).forEach(([sel, html]) => {
      const el = document.querySelector(sel);
      if (el) el.innerHTML = html;
    });

    // Input placeholders
    Object.entries(t.placeholders).forEach(([id, text]) => {
      const el = document.getElementById(id);
      if (el) el.placeholder = text;
    });

    // Settings switch labels
    const switchSpans = document.querySelectorAll('#view-settings .switch-row span');
    t.switches.forEach((txt, idx) => {
      if (switchSpans[idx]) switchSpans[idx].textContent = txt;
    });

    // Settings field labels (preserve volume % span)
    const setLabels = document.querySelectorAll('#view-settings .field-label');
    setLabels.forEach((lbl) => {
      const nextId = lbl.nextElementSibling?.id;
      if (lbl.querySelector('#set-vol-label')) {
        const pct = document.getElementById('set-vol-label')?.textContent || '28%';
        lbl.innerHTML = `<i class="bi bi-volume-up-fill me-1"></i>${t.settingsLabels.vol} (<span id="set-vol-label">${pct}</span>)`;
      } else if (nextId === 'set-nickname') {
        lbl.textContent = t.settingsLabels.nick;
      } else if (nextId === 'set-launch-mode') {
        lbl.textContent = t.settingsLabels.mode;
      } else if (nextId === 'set-custom-exe') {
        lbl.textContent = t.settingsLabels.customExe;
      } else if (nextId === 'set-custom-args') {
        lbl.textContent = t.settingsLabels.customArgs;
      }
    });

    const select = document.getElementById('set-language');
    if (select && select.value !== code) select.value = code;
  }

  function initLanguage() {
    const saved = localStorage.getItem(LANG_KEY) || 'id';
    applyLanguage(saved);

    const select = document.getElementById('set-language');
    if (select) {
      select.value = saved;
      select.addEventListener('change', (e) => {
        applyLanguage(e.target.value);
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initLanguage);
  } else {
    initLanguage();
  }

  window.FanI18N = { applyLanguage };
})();