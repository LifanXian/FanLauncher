// Pakai:  node tools/buat-manifest.js C:\path\ke\FanClient
// Membaca semua file di FanClient/files lalu menulis FanClient/manifest.json
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const repo = path.resolve(process.argv[2] || '.');
const root = path.join(repo, 'files');
if (!fs.existsSync(root)) {
  console.error(`Folder tidak ada: ${root}`);
  process.exit(1);
}
const files = [];
(function walk(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(full);
    else {
      const data = fs.readFileSync(full);
      const rel = path.relative(root, full).split(path.sep).join('/');
      if (data.length >= 100 * 1024 * 1024) console.warn(`PERINGATAN: ${rel} terlalu besar untuk repo GitHub (100 MB).`);
      files.push({ path: rel, size: data.length, sha256: crypto.createHash('sha256').update(data).digest('hex') });
    }
  }
})(root);
fs.writeFileSync(path.join(repo, 'manifest.json'), JSON.stringify({ files }, null, 2));
console.log(`manifest.json dibuat: ${files.length} file`);
