# FanLauncher — SA-MP 0.3.7 / open.mp Desktop Launcher

Launcher desktop **sungguhan** (bukan simulasi) bergaya **FiveM (Cfx.re)** buatan **FanStudio**, sudah terpasang ikon **FanStudio (`build/icon.ico`)** dan wallpaper malam **Grove Street Families (`assets/wallpaper.jpg`)**.

---

## Fitur Asli yang Benar-Benar Berjalan

1. **Sinkronisasi SA-MP Nyata**
   - Membaca & menulis **Nickname** langsung ke Registry Windows (`HKCU\Software\SAMP\PlayerName`).
   - Deteksi otomatis lokasi folder **`gta_sa.exe`** dari Registry Windows.
   - Membaca & menulis daftar **Favorit** langsung dari file biner asli SA-MP **`Documents\GTA San Andreas User Files\SAMP\USERDATA.DAT`** (termasuk dukungan path OneDrive Documents & auto-backup `.fanlauncher.bak` sebelum menulis).

2. **Query UDP SA-MP Live (Real-Time)**
   - Protokol UDP asli SA-MP (`'i'` info, `'p'` ping RTT ms, `'r'` rules server, `'d'` daftar pemain/scoreboard).
   - Grafik ping live pada panel inspector server.

3. **Layar Pilih Karakter (Slot Nickname) & Loading Screen FiveM**
   - Kelola hingga **4 slot karakter RP** (default Slot 1: `Fans_Corleon`). Saat klik **MASUK KOTA**, nama slot otomatis ditulis ke Windows Registry sebelum membuka game.
   - Loading screen sinematik menampilkan **progres nyata**: tulis Registry → handshake UDP server → verifikasi `gta_sa.exe` & `samp.exe` → jalankan client → pantau proses `gta_sa.exe` lewat `tasklist`.
   - Musik ambient sintesis opsional (Web Audio API) yang bisa dinyalakan/dimatikan.

4. **Modpack & File Manager**
   - Pemindaian real file GTA (`gta_sa.exe`, `samp.exe`, `samp.dll`, `vorbisFile.dll`) dan folder mod (`modloader`, `moonloader`, `cleo`).
   - Downloader HTTP/HTTPS langsung dengan progres MB/s, ETA, tombol batal, dan **ekstrak `.zip` otomatis** (memakai PowerShell `Expand-Archive` / `tar.exe` bawaan Windows 10/11).

---

## Cara Menjalankan & Build Jadi File `.exe` (Windows 10/11)

### Persiapan
Install **Node.js LTS** (versi 20 atau 22 ke atas) dari [https://nodejs.org/](https://nodejs.org/).

### 1. Uji Coba Langsung (Mode Dev)
- Ekstrak semua isi folder **`FanLauncher`**.
- Klik 2x file **`dev-start.bat`** (otomatis menjalankan `npm install` pada pembukaan pertama, lalu membuka FanLauncher).

### 2. Build Jadi Installer `FanLauncher-Setup-1.0.0.exe` & `FanLauncher-Portable-1.0.0.exe`
- Klik 2x file **`build-windows.bat`**.
- Tunggu hingga selesai, folder **`dist\`** akan terbuka otomatis berisi:
  - `FanLauncher-Setup-1.0.0.exe` (Installer lengkap seperti SA-MP installer dengan shortcut Desktop & ikon FanStudio).
  - `FanLauncher-Portable-1.0.0.exe` (Versi langsung pakai tanpa install).

---

## Catatan Penting

- **Windows SmartScreen:** Karena file `.exe` hasil build lokal tidak memakai sertifikat *code-signing* berbayar, saat pertama dibuka di PC lain Windows mungkin menampilkan peringatan *"Windows protected your PC"*. Klik **More info → Run anyway**.
- **Folder `Program Files (x86)`:** Jika GTA San Andreas diletakkan di `C:\Program Files (x86)`, jalankan FanLauncher sebagai **Administrator** bila Windows menolak akses menulis modpack atau membuka `samp.exe`.
- **Server Khusus / Private Launcher:** Untuk mengarah langsung ke URL unduhan modpack server Anda, masukkan link langsung file `.zip` (VPS Nginx, Cloudflare R2, atau GitHub Releases) di menu **File & Mod**.
- **Ganti Ikon / Wallpaper:**
  - Ikon installer & taskbar: `build/icon.ico` dan `assets/icon.png` (diolah dari logo FanStudio).
  - Wallpaper default: `assets/wallpaper.jpg` (bisa juga diganti langsung lewat menu **Pengaturan → Pilih Wallpaper Lain** tanpa rebuild).