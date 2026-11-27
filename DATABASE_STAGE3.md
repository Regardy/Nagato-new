# Database refactor — Tahap 3

## Cakupan

Integrasi dispatcher dan reset otomatis saja. `AUDIT_DATABASE.md` tetap menjadi laporan historis audit sebelum refactor; helper Tahap 2 yang ditemukan adalah `lib/user-service.js`. Folder `plugins/`, session, dan `database.json` produksi tidak diubah oleh perbaikan regresi ini. Pengujian menggunakan database fixture di memori, bukan startup bot. Perubahan pengguna yang sudah ada sebelum pengerjaan dipertahankan.

## Perubahan

- `handler.js`: user dibuat/dibaca lewat `getUser()`; inisialisasi minimal lama dan dynamic import initializer per pesan dihapus. PN/LID untuk database dipetakan sekali, tanpa menebak PN dari suffix LID. `m.sender` dan getter serializer tidak ditimpa: kunci database/settlement tersedia sebagai `m.userJid` dan `extra.userJid`. Otorisasi grup membandingkan JID transport dengan alias peserta secara utuh; mention/caption mempertahankan namespace LID. Transport key dan record JID lama tidak digabung/dihapus.
- `lib/database.js`: default chat/settings dipisahkan menjadi `initializeChatAndSettings()`, sehingga handler tidak menjalankan constructor user lama lagi. Default dan field ekstensi non-user tetap dipertahankan.
- Billing command: izin non-premium/registrasi/level diperiksa lebih dahulu. Level number/string harus lolos `Number.isFinite(Number(level))`; nilai nonnumerik diperlakukan sebagai 0 untuk guard tanpa menulis ulang field. `plugin.limit` true berarti 1, false/tidak ada/0 berarti gratis, angka harus safe integer nonnegatif. `authorizeAndUseLimit()` memeriksa izin premium dan debit dalam transaksi yang sama sebelum `await plugin.call()`, termasuk command premium berbiaya 0. `checkAndUseLimit()` tetap tersedia sebagai API kompatibilitas helper. Tidak ada debit kedua di `finally`. `m.limit` hanya laporan biaya yang benar-benar dipakai.
- Bila plugin melempar error, biaya yang sudah didebit dikembalikan lewat `refundLimit()` sebelum lease handler dilepas. Eksistensi akun diperiksa di dalam transaksi; akun hilang/tidak valid menghasilkan `null` tanpa write, error refund, atau inisialisasi ulang. Kegagalan write refund tetap dilog dan tidak diklaim berhasil. Normal return, termasuk penolakan/error yang ditangkap sendiri oleh plugin, tetap billable seperti perilaku sebelumnya; membedakan no-op/sukses membutuhkan kontrak plugin tahap berikutnya.
- `getEntitlement()` memakai aturan premium/owner yang sama dengan helper debit dan reset, tetapi hasil awalnya hanya konteks hook. Keputusan izin premium yang otoritatif memakai waktu di dalam transaksi `authorizeAndUseLimit()`, bukan cache sebelum debit; `extra.isPrems` disegarkan dari hasil transaksi.
- `_antierror.js` diprioritaskan dalam urutan dispatcher tanpa mengubah file plugin dan hanya dijalankan sekali, sehingga hook pemulihan mendahului validasi saldo meskipun urutan registry berubah. Hook aktual dapat clamp saldo negatif menjadi 0; NaN yang belum dipulihkan tetap ditolak secara fail-closed, bukan diberi saldo gratis.
- Rollback commit memakai nilai yang benar-benar diterapkan untuk menghitung inverse delta. Reward legacy yang masuk selama `db.write()` menunggu tetap dipertahankan; tidak menimpa saldo dengan snapshot lama.
- `lib/user-service.js`: lease aktivitas bersama membolehkan command tetap berjalan bersamaan. Reset mengambil barrier eksklusif: tunggu seluruh handler aktif, termasuk `all`, `before`, command, refund, `after`, EXP/statistik dan finalisasi; tahan pesan baru sampai write reset selesai. Antrean transaksi pendek tetap terpisah dari lease ini, bukan lock transaksi yang ditahan selama request jaringan.
- Fast path reset yang sudah ada dipertahankan: periksa tanggal marker sebelum antrean transaksi/barrier agar reset no-op tidak menahan pesan baru di belakang handler lambat. Reset yang memang due memeriksa marker lagi setelah memperoleh barrier. Guard loop melewati key non-JID serta record null/undefined/array/primitif tanpa menggagalkan user valid.
- `flushDatabase()` memasukkan flush periodik ke antrean write yang sama dengan helper. Ini mencegah periodic snapshot menyimpan state reset/debit yang masih menunggu commit dan mungkin di-rollback.
- `main.js`: reset otomatis hanya memanggil `resetLimits()`, catch-up saat startup sebelum plugin dimuat, lalu pemeriksaan setiap 60 detik. Timer lama dibersihkan dan invocation yang masih berjalan digabung. Marker dan saldo dikelola helper, bukan assignment langsung scheduler. Write gagal tidak menghasilkan log sukses.
- Pemuatan DB ditunggu dan error baca tidak lagi ditelan menjadi default kosong yang berpotensi menimpa file lama.

## Kebijakan yang dipakai

Mengikuti helper Tahap 2 yang sudah ada: user baru limit 20/level 1; reset harian mengganti saldo menjadi 50, melewati owner serta premium aktif/permanen. Marker root `lastReset` tetap tanggal `id-ID` zona `Asia/Jakarta`; catch-up hanya untuk hari berjalan. Field lama/ekstensi tidak direduksi menjadi whitelist.

Plugin cukup mendeklarasikan `handler.limit`; jangan mengurangi biaya command yang sama secara manual. Reward, transfer, toko dan penyesuaian saldo adalah operasi lain dan belum dimigrasikan pada tahap ini.

## Verifikasi offline

```sh
node --experimental-vm-modules --test --test-timeout=10000 "test file/test-database-stage3.mjs"
node --check handler.js
node --check main.js
node --check lib/database.js
node --check lib/user-service.js
node --check "test file/test-database-stage3.mjs"
node "test file/test-buttons-compat.mjs"
node --test "test file/test-audiosticker-dispatch.mjs"
```

Suite Tahap 3 menjalankan sumber handler/helper aktual dalam VM dengan serializer, builder pesan, transport, logger dan timer terisolasi. `_antierror.js` aktual dievaluasi dalam VM dengan database fixture; file plugin tidak disunting. Tidak mengevaluasi entrypoint produksi atau membuka socket WhatsApp. Peringatan ExperimentalWarning berasal dari VM modules pada runner pengujian, bukan syntax error aplikasi.

Kasus mencakup preservasi/default user-chat-settings; dua command berebut satu limit; PN/LID; reset menunggu after-hook; rollback dan retry write gagal; flush versus staged reset; scheduler catch-up/reload; early return tanpa NaN; refund sebelum reset; expiry/permanen premium; antrean reset menahan pesan baru; gagal debit tidak menjalankan plugin; metadata gratis/tidak sah/izin gagal; normalisasi string numerik versus saldo rusak; pelepasan lease setelah error; dan LID tanpa mapping. Import relatif dan named export helper diperiksa terpisah, karena `node --check` saja tidak memvalidasi resolusi import.

### Penutupan delapan regresi Tahap 3

Suite `test-database-stage3.mjs`: **27 tes lulus, 0 gagal**. Kasus `R1`–`R8` secara khusus membuktikan:

| Poin | Bukti pengujian |
|---|---|
| R1 — identitas | Getter sender LID tetap utuh; debit/EXP memakai PN terverifikasi; admin memakai alias JID peserta tanpa menyamakan digit PN/LID; caption/mention add/remove/promote/demote tetap LID. |
| R2 — level | NaN, null, undefined, string rusak, Infinity, boolean dan objek tidak meloloskan syarat level; string numerik valid dibandingkan sebagai angka. |
| R3 — no-op reset | Saat command lambat masih aktif, reset hari yang sama segera selesai dan command kedua tetap berjalan; no-op di dalam lease juga tidak deadlock. Implementasi fast path yang sudah benar dipertahankan. |
| R4 — rollback | Write debit/kredit sengaja digagalkan setelah reward legacy +5 masuk; saldo akhir mempertahankan reward untuk saldo number maupun string numerik. Antrean dapat dipakai lagi sesudah gagal. |
| R5 — akun terhapus | Plugin menghapus akun setelah debit lalu throw: akun tetap tidak ada dan tidak muncul laporan biaya/refund gagal. Refund yang mengantre juga memeriksa ulang eksistensi saat transaksi dijalankan. |
| R6 — entri reset | Key kosong/non-JID dan record null/undefined/array/primitif dilewati; user valid tetap di-reset, owner/premium dilewati, ekstensi dan marker benar. Guard yang sudah benar dipertahankan. |
| R7 — recovery | Plugin command sengaja didaftarkan sebelum `_antierror`; hook aktual tetap berjalan tepat sekali sebelum validasi untuk saldo negatif/NaN. |
| R8 — expiry | Jam fixture berganti tepat ke waktu expiry setelah pengecekan awal: command premium berbiaya 0/1 ditolak tanpa debit. Otorisasi yang mengantre juga memakai waktu transaksi terbaru; command biasa pengguna expired tetap membayar. |

Perbaikan tambahan penghalang suite awal: pemanggilan `checkAndUseLimit()` tanpa import di handler diganti jalur `authorizeAndUseLimit()` yang diimpor dan diuji melalui linking modul VM aktual. Hasil offline ini bukan klaim pengujian receive path WhatsApp live.

## Batas yang masih berlaku

- **Plugin belum dimigrasikan.** Khusus `plugins/resetlimit.js`, reset manual lama (default 25, semua user, tanpa marker harian) masih ada dan belum memakai barrier/helper. Jangan menganggap reset manual aman terhadap command bersamaan sebelum tahap migrasi plugin selesai. Jangan menguji reset manual di produksi sebagai bagian verifikasi tahap ini.
- Direct writes/reward, scheduler plugin, background task yang tidak di-await, command owner arbitrer, serta proses OS lain tidak otomatis mengikuti transaksi helper. Ini bukan jaminan single-writer menyeluruh.
- Plugin legacy yang masih memakai `db.data.users[m.sender]` belum otomatis berpindah ke record PN ketika sender transport berbentuk LID. Migrasi tersebut tetap tahap plugin berikutnya; jangan menimpa `m.sender` atau menggabungkan akun lama untuk menyamarkan batas ini.
- Command yang tidak pernah settle menahan reset dan pesan yang menunggu di belakangnya. Timeout/cancellation harus benar-benar menghentikan aktivitas sebelum lease boleh dilepas; melepaskan lease paksa ketika plugin masih menulis tidak aman.
- Jangan memanggil `resetLimits()` dari dalam lease pesan aktif: helper menolak dengan `RESET_DURING_ACTIVITY` agar tidak self-deadlock. Scheduler memanggilnya dari luar handler. Integrasi reset manual kelak perlu jalur eksklusif di luar lease pesan, bukan sekadar mengganti satu baris plugin.
- Reservasi/refund ini bukan jurnal durabel, deduplikasi message ID, atau exactly-once lintas crash/restart. Mutasi plugin lain belum mempunyai rollback transaksional.
- Belum dilakukan: startup bot live, pengiriman WhatsApp, perubahan tanggal mesin, tes disk-full nyata, atau uji deployment multiproses. `npm test` penuh tidak dijalankan karena beberapa self-check lama membuat socket; suite offline terarah di atas yang dipakai.
