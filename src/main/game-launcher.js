const { spawn, execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const { shell } = require('electron');
const { writePlayerName, writeGtaExePath, sanitizeNickname } = require('./samp-registry');
const { queryServer } = require('./samp-query');

function isProcessRunning(imageName) {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve(false);
    execFile(
      'tasklist',
      ['/FI', `IMAGENAME eq ${imageName}`, '/NH'],
      { windowsHide: true, timeout: 3000 },
      (err, stdout) => {
        if (err || !stdout) return resolve(false);
        resolve(stdout.toLowerCase().includes(imageName.toLowerCase()));
      }
    );
  });
}

function findInjectorExe() {
  const candidates = [];
  if (process.resourcesPath) {
    candidates.push(path.join(process.resourcesPath, 'samp_inject.exe'));
  }
  candidates.push(path.join(__dirname, '..', '..', 'samp_inject.exe'));
  candidates.push(path.join(__dirname, 'samp_inject.exe'));
  return candidates.find((p) => fs.existsSync(p)) || '';
}

function parseAddress(rawIp, rawPort) {
  let ip = String(rawIp || '').trim().replace(/^samp:\/\//i, '').replace(/\/.*$/, '');
  let port = Number(rawPort);

  const match = ip.match(/^([^:\s]+):(\d+)$/);
  if (match) {
    ip = match[1];
    if (!Number.isFinite(port) || port < 1 || port > 65535) {
      port = Number(match[2]);
    }
  }
  if (!Number.isFinite(port) || port < 1 || port > 65535) {
    port = 7777;
  }
  return { ip, port };
}

let activeCancelFlag = false;

function cancelLaunchSequence() {
  activeCancelFlag = true;
  return { ok: true };
}

function buildCustomArgs(template, ctx) {
  const tokens = String(template || '-c -n {name} -h {ip} -p {port}')
    .match(/(?:[^\s"]+|"[^"]*")+/g) || [];
  return tokens
    .map((t) =>
      t
        .replace(/^"|"$/g, '')
        .replace(/\{ip\}/g, ctx.ip)
        .replace(/\{port\}/g, String(ctx.port))
        .replace(/\{name\}/g, ctx.name)
        .replace(/\{pass\}/g, ctx.pass || '')
    )
    .filter((t) => t.length > 0);
}

async function launchSequence(payload, onStatus) {
  activeCancelFlag = false;
  const emit = (step, percent, title, detail, extra = {}) => {
    if (onStatus) onStatus({ step, percent, title, detail, ...extra });
  };

  const { ip, port } = parseAddress(
    payload.ip ?? payload.host ?? payload.address ?? payload.server?.ip ?? '',
    payload.port ?? payload.server?.port
  );
  const nickname = sanitizeNickname(payload.nickname ?? payload.nick ?? '');
  const password = String(payload.password || '');
  const gtaPath = String(payload.gtaPath ?? payload.gtaDir ?? '').trim();
  const launchMode = payload.launchMode || 'samp';

  if (!ip || port < 1 || port > 65535) {
    emit('error', 0, 'Alamat Server Tidak Valid', 'Pastikan IP dan Port server sudah benar.');
    return { ok: false, error: 'Alamat server tidak valid.' };
  }
  if (nickname.length < 3) {
    emit('error', 0, 'Nickname Belum Valid', 'Masukkan minimal 3 karakter (tanpa spasi).');
    return { ok: false, error: 'Nickname minimal 3 karakter.' };
  }

  // Step 1: Registry sync
  emit('registry', 18, 'Menyinkronkan Identitas SA-MP', `Menulis Nickname "${nickname}" ke Windows Registry...`);
  if (process.platform === 'win32') {
    const regRes = await writePlayerName(nickname);
    if (!regRes.ok) {
      emit('error', 18, 'Gagal Menulis Registry', regRes.reason);
      return { ok: false, error: regRes.reason };
    }
    if (gtaPath && fs.existsSync(path.join(gtaPath, 'gta_sa.exe'))) {
      await writeGtaExePath(gtaPath);
    }
  }
  if (activeCancelFlag) return { ok: false, cancelled: true };

  // Step 2: Live UDP handshake check
  emit('query', 42, 'Handshake UDP ke Server', `Menghubungi ${ip}:${port}...`);
  const serverInfo = await queryServer(ip, port, { timeoutMs: 3000, precisePing: true });
  if (activeCancelFlag) return { ok: false, cancelled: true };

  if (serverInfo.online) {
    emit(
      'query_ok',
      58,
      'Server Terhubung',
      `${serverInfo.hostname} • ${serverInfo.players}/${serverInfo.maxPlayers} pemain • Ping ${serverInfo.ping} ms`,
      { serverInfo }
    );
  } else {
    emit(
      'query_warn',
      55,
      'Server Tidak Merespons UDP',
      'Tetap mencoba membuka game — server mungkin memblokir query.'
    );
  }

  // Step 3: Validate GTA folder & executables
  emit('files', 72, 'Memeriksa File Game', gtaPath || 'Folder belum dipilih');
  if (!gtaPath || !fs.existsSync(gtaPath)) {
    emit('error', 72, 'Folder GTA San Andreas Belum Diatur', 'Pilih folder GTA San Andreas Anda di tab File & Mod atau Pengaturan.');
    return { ok: false, error: 'Folder GTA San Andreas belum dipilih.' };
  }

  const gtaExe = path.join(gtaPath, 'gta_sa.exe');
  const sampDll = path.join(gtaPath, 'samp.dll');
  const sampExe = path.join(gtaPath, 'samp.exe');

  if (!fs.existsSync(gtaExe)) {
    emit('error', 72, 'gta_sa.exe Tidak Ditemukan', `Tidak ada file gta_sa.exe di:\n${gtaPath}`);
    return { ok: false, error: 'gta_sa.exe tidak ditemukan.' };
  }

  if (activeCancelFlag) return { ok: false, cancelled: true };

  // Step 4A: Direct Inject samp.dll (tanpa buka samp.exe)
  const injectorPath = findInjectorExe();
  const useDirectInject =
    process.platform === 'win32' &&
    launchMode !== 'custom' &&
    payload.forceSampExe !== true &&
    Boolean(injectorPath);

  if (useDirectInject) {
    if (!fs.existsSync(sampDll)) {
      emit('error', 76, 'samp.dll Tidak Ditemukan', `File samp.dll tidak ada di:\n${gtaPath}`);
      return { ok: false, error: 'samp.dll tidak ditemukan.' };
    }

    emit('spawn', 86, 'Inject samp.dll & Membuka GTA SA', `Langsung masuk ke ${ip}:${port} sebagai ${nickname}...`);
    const injArgs = [gtaPath, nickname, ip, String(port)];
    if (password) injArgs.push(password);

    const injRes = await new Promise((resolve) => {
      execFile(injectorPath, injArgs, { windowsHide: true, timeout: 20000 }, (err, _stdout, stderr) => {
        if (err) {
          resolve({ ok: false, error: (stderr || err.message).trim() });
        } else {
          resolve({ ok: true });
        }
      });
    });

    if (!injRes.ok) {
      emit('error', 86, 'Gagal Direct Inject samp.dll', injRes.error);
      return { ok: false, error: injRes.error };
    }
  } else {
    // Step 4B: Mode Custom atau fallback samp.exe
    if (launchMode !== 'custom' && !fs.existsSync(sampExe)) {
      emit('error', 72, 'samp.exe & samp_inject.exe Tidak Ada', `Install SA-MP 0.3.7 ke:\n${gtaPath}\natau compile samp_inject.exe.`);
      return { ok: false, error: 'samp.exe tidak ditemukan.' };
    }

    const targetExe = launchMode === 'custom' && payload.customExe
      ? (path.isAbsolute(payload.customExe) ? payload.customExe : path.join(gtaPath, payload.customExe))
      : sampExe;

    if (!fs.existsSync(targetExe)) {
      emit('error', 80, 'Executable Tidak Ditemukan', targetExe);
      return { ok: false, error: `Executable tidak ditemukan: ${targetExe}` };
    }

    const args = launchMode === 'custom'
      ? buildCustomArgs(payload.customArgs, { ip, port, name: nickname, pass: password })
      : (password ? [`${ip}:${port}`, password] : [`${ip}:${port}`]);

    emit(
      'spawn',
      86,
      'Membuka San Andreas Multiplayer',
      injectorPath
        ? `Menjalankan ${path.basename(targetExe)} → ${ip}:${port}`
        : `samp_inject.exe belum ada, fallback ke ${path.basename(targetExe)} → ${ip}:${port}`
    );

    try {
      const child = spawn(targetExe, args, {
        cwd: gtaPath,
        detached: true,
        stdio: 'ignore',
        windowsHide: false,
      });
      await new Promise((res, rej) => {
        child.once('error', rej);
        child.once('spawn', res);
        setTimeout(res, 350);
      });
      child.unref();
    } catch (err) {
      if (process.platform === 'win32' && launchMode !== 'custom') {
        try {
          const uri = `samp://${ip}:${port}${password ? '/' + encodeURIComponent(password) : ''}`;
          await shell.openExternal(uri);
        } catch {
          emit('error', 86, 'Gagal Menjalankan samp.exe', `${err.message}. Jalankan FanLauncher sebagai Administrator.`);
          return { ok: false, error: err.message };
        }
      } else {
        emit('error', 86, 'Gagal Menjalankan Game', err.message);
        return { ok: false, error: err.message };
      }
    }
  }

  if (activeCancelFlag) return { ok: false, cancelled: true };

  // Step 5: Poll real gta_sa.exe process
  if (process.platform === 'win32') {
    emit('waiting', 92, 'Menunggu GTA San Andreas Terbuka', 'Sedang menunggu proses gta_sa.exe aktif di Windows...');
    const maxAttempts = 20;
    let detected = false;
    for (let i = 0; i < maxAttempts; i++) {
      if (activeCancelFlag) return { ok: false, cancelled: true };
      const running = await isProcessRunning('gta_sa.exe');
      if (running) {
        detected = true;
        break;
      }
      await new Promise((r) => setTimeout(r, 1200));
    }
    if (detected) {
      emit('running', 100, 'Berhasil Masuk Game!', `Selamat bermain sebagai ${nickname} di ${ip}:${port}`);
      return { ok: true, detected: true, nickname, directInject: useDirectInject };
    }
    emit('launched_unconfirmed', 100, 'Perintah Launch Terkirim', 'Bila GTA belum tampil, cek Task Manager atau Firewall/Defender.');
    return { ok: true, detected: false, nickname, directInject: useDirectInject };
  }

  emit('running', 100, 'Perintah Launch Terkirim', `${ip}:${port}`);
  return { ok: true, detected: false, nickname };
}

module.exports = {
  launchSequence,
  cancelLaunchSequence,
  findInjectorExe,
};