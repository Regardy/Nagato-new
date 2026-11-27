# AUDIT DATABASE — Bot WhatsApp

**Proyek:** `/home/rega/Projects/Bot`  
**Tanggal pemeriksaan:** 26 November 2026, WIB  
**Status:** audit saja; tidak ada refactor, migrasi, perubahan database, instalasi dependency, atau startup bot. Satu-satunya berkas proyek yang dibuat untuk audit adalah `AUDIT_DATABASE.md`.

## 1. Ringkasan dan batas verifikasi

Masalah utama bukan sekadar kemampuan lowdb menulis JSON. Alur aplikasi belum mempunyai transaksi terpusat untuk identitas pengguna, validasi saldo, reservasi biaya, reward, dan reset. Ada cacat konkret yang dapat menghasilkan saldo `NaN`, saldo pengirim hilang, premium kedaluwarsa tetap bebas biaya, serta reward berulang ketika command bertumpuk.

Pemeriksaan mencakup 739 berkas JavaScript/ESM/CJS, termasuk seluruh 686 plugin `.js`, ditambah konfigurasi, entrypoint dan metadata struktur JSON. Pemindaian literal seluruh sumber dilengkapi AST, pemeriksaan computed key/alias/destructuring, penelusuran pemuatan plugin dan pengujian terisolasi. Dependency penyimpanan yang benar-benar terpasang juga dibaca. `.git`, `sessions`, `tmp`, media dan isi umum `node_modules` bukan sasaran pemetaan fitur; session/kredensial tidak dibaca. Data pribadi pengguna tidak disalin ke laporan.

Graph diindeks penuh sebagai `home-rega-Projects-Bot`, generasi `2026-11-26T15:38:03Z`. Coverage diperiksa untuk file bukti inti dan scope `plugins`/`lib`. Gap parser `plugins/ai-hutao.js:1–5,73–130` ditutup dengan membaca sumber langsung. Dependency lowdb/steno dikecualikan dari indeks sehingga diperiksa langsung. Graph tidak andal untuk resolusi dinamis `plugin.call`: hasilnya bahkan menghubungkan beberapa nama generik ke simbol tidak terkait. Karena itu sumber aktual, bukan edge spekulatif graph, menjadi dasar kesimpulan.

AST modern berhasil memproses semua JavaScript selain dua plugin: `ai-hutao.js:117` dan `downloader-all.js:9`. Keduanya diperiksa langsung dan `node --check` mengonfirmasi syntax error. Inventaris memasukkan sumber plugin tersebut, tetapi **tidak menganggap plugin berhasil dimuat**. `plugins/index` tidak ada saat audit; loader memakai folder `plugins` tingkat atas (`main.js:236–253`).

Pengujian menggunakan sumber yang dibaca ke VM dengan objek database baru di memori dan pengiriman pesan yang di-mock. Tidak ada koneksi WhatsApp, pengiriman pesan, pembacaan session, atau penulisan `database.json`. Bukti race dispatcher dibatasi sebagai model interleaving ekspresi sumber, bukan pengujian bot live. Tidak ada klaim bahwa data produksi sudah mengalami semua cacat ini.

## 2. Database dan kontrak skema yang harus dipertahankan 100%

### 2.1 Backend dan struktur akar

- Backend aktif: **lowdb v3, adapter `JSONFile`, penyimpanan `database.json`**, bukan MongoDB (`main.js:28,38`; `package.json:68`). Path relatif mengikuti working directory proses, bukan otomatis direktori entrypoint.
- `global.db.data` adalah objek mutable bersama dalam memori. Akses `db.data` di plugin adalah akses ke global yang sama, bukan koneksi database terpisah.
- `lib/mongoDB.js` menyediakan adapter alternatif dan `mongoose` tercantum di dependency, tetapi entrypoint aktif tidak memilih/mengimpornya. Kehadirannya tidak membuktikan MongoDB sedang dipakai.
- Root default `main.js:54–62`: `users`, `chats`, `stats`, `msgs`, `sticker`, `settings`, masing-masing objek. Spread root lama mempertahankan properti tambahan, bukan memvalidasinya.
- Snapshot JSON saat audit: 3 record user, 2 chat, 1 settings; `stats`, `msgs`, `sticker` kosong. Tidak ditemukan `lastReset` pada root maupun record user dalam snapshot ini. Semua saldo `limit` snapshot bertipe number/integer; pengujian string/NaN dalam laporan menggunakan fixture terpisah.
- `users` dipetakan menurut JID string. Handler mencoba memakai PN `...@s.whatsapp.net`, tetapi jalur lain masih memakai JID mentah termasuk LID. Jangan menghapus/menggabungkan kunci lama tanpa rekonsiliasi dan persetujuan.
- `chats` dipetakan menurut chat JID, `settings` menurut `conn.user.jid`. Bentuk isi `stats` per plugin dibuat di `handler.js:444–465`: `total`, `success`, `last`, `lastSuccess` berupa number/timestamp. `msgs` dan `sticker` bersifat dinamis; snapshot kosong tidak berarti fieldnya boleh dihapus.

### 2.2 Field penting limit, premium, dan waktu

| Path/properti | Tipe/bentuk saat ini | Default/penulis dan makna |
|---|---|---|
| `users[jid].limit` | number yang diharapkan, tetapi tidak ditegakkan | Handler 10, initializer lengkap 20; owner/reward/shop/transfer/reset dapat mengubahnya. Ini saldo gabungan, bukan kolom terpisah kuota harian dan limit berbayar. |
| `users[jid].premium` | boolean | Default `false`; owner mengubahnya. Tidak konsisten dipakai sebagai sumber otorisasi. |
| `users[jid].premiumTime` | number timestamp epoch milidetik; 0 nonpremium | Owner menulis timestamp atau `Infinity` untuk permanen. `Infinity` bukan nilai JSON yang round-trip: menjadi `null`. |
| `users[jid].role` | string | Default `Newbie`; juga dipakai untuk rank RPG serta label `Premium user`/`Free user`. Satu field memiliki beberapa makna. |
| `users[jid].lastclaim` | number timestamp milidetik | Default 0. Dipakai bersama claim, claimlimit, airdrop, collect, gajian dengan cooldown berbeda. Ejaan tepat seluruhnya huruf kecil. |
| `users[jid].freelimit` | number timestamp ketika berhasil | Dipakai `rpg-freelimit.js`; tidak ada default di initializer lengkap. |
| `users[jid].lastredeem` | number timestamp | Ditulis `claimredeem.js`; fallback baca 0. Bukan histori per kode. |
| `users[jid].lastcode` | number timestamp | Sistem `rpg-reedem.js` terpisah; ditambah bila belum ada. |
| `users[jid].lastDailyQuest`, `.dailyQuest` | number dan object | `rpg-quest.js:5–18`; `dailyQuest` berisi `work`, `hunt`, `mancing`, `done`. |
| `users[jid].lastmirror` | number timestamp | Ditambah oleh `rpg-mirror.js:5,42`. |
| `users[jid].registered` | boolean | Default `false`, daftar menulis `true`. `owner-addprem.js:24` justru membuat `register:false`; keduanya tidak boleh diam-diam dianggap field yang sama. |
| `users[jid].lastWarn`, `.warn`, `.warning` | properti berbeda | Handler membuat `lastWarn`; initializer membuat `warn`; beberapa plugin membaca `warning`. Jangan rename/merge otomatis. |
| `global.db.data.lastReset` | string tanggal lokal `id-ID` di Asia/Jakarta | Marker **root**, bukan timestamp user. Ditulis hanya reset otomatis di `main.js:297,309–310`; belum ada pada snapshot. |
| `global.db.data.redeem` | object dinamis | `code:string`, `limit:number`, `exp:number`, `money:number`, `expired:number` timestamp; ditulis `set-redeem.js:18–24`. Belum ada pada snapshot. `redeem.limit` adalah konfigurasi hadiah, bukan saldo user. |
| `m.limit` / `plugin.limit` | sementara / metadata fungsi | Bukan kolom database. `false`/tidak ada berarti tidak ditagih, `true` berarti biaya 1, angka berarti biaya nominal. Handler menetapkan `m.limit` lalu mendebit saldo di finally. |

**Kontrak preservasi:** pertahankan nama, kapitalisasi, nesting, kunci JID, seluruh record, nilai yang sudah ada, serta field ekstensi yang belum dikenali. Skema tidak boleh diganti dengan objek minimal seperti `{limit,premium}`. Tabel default lengkap dan inventaris semua 158 nama field user yang ada di snapshot disertakan di lampiran. Field snapshot yang tidak ada pada initializer tetap bagian kontrak data lama.

`lib/database.js:166–170` saat ini hanya menambahkan properti yang belum ada; tidak mengganti nilai yang bertipe salah, `null`, `NaN`, negatif, atau tidak aman. Ini perilaku yang didokumentasikan, **bukan rekomendasi untuk dipertahankan sebagai bug**. Perbaikan validasi nilai rusak memerlukan kebijakan eksplisit; jangan otomatis menimpa saldo lama dengan default.

### 2.3 Default yang saling berbeda

| Jalur | Nilai awal/perilaku |
|---|---|
| `handler.js:120–128` | `premiumTime:0, limit:10, lastWarn:0, level:0, exp:0, role:'Newbie'`; coercive `isNaN` untuk limit/exp/level. |
| `lib/database.js:4–139,159–170` | Default lengkap, `limit:20`, `level:1`, `premium:false`, `registered:false`, dan inventaris RPG; hanya PN sender yang diproses. |
| `plugins/main-daftar.js:27–30` | Jika akun hilang, membuat objek minimal seperti handler, limit 10. |
| `plugins/owner-addlimit.js:19` | Jika akun hilang, hanya `{limit:0}`. |
| `plugins/owner-addprem.js:18–27` | Akun minimal limit 10, level 0, `register:false`; meminta nama melalui await sebelum assign. |
| `plugins/_alert.js:10–11` | Membuat `{}` untuk sender chat pribadi yang belum ada. |
| `plugins/resetlimit.js:3–5` | Set seluruh saldo ke 25 secara default; argumen owner dapat mengganti jumlah. |
| `main.js:312–324` | Reset harian set saldo ke 50 untuk nonpremium menurut predikat lokalnya. |
| `plugins/main-limit.js:24–37` | UI menyatakan denominator 1000, bukan nilai reset/default yang sebenarnya. |

## 3. Alur baca/tulis dan seluruh jalur limit

### 3.1 Entry point, handler, library, persistence

1. `package.json:12–16` → `index.js:45–78,91` → worker `main.js`.
2. `main.js:38–64`: baca JSON, tambah root default. `handler.js:56` menunggu load bila data null.
3. `main.js:208,226` memasang async handler ke event `messages.upsert`; tidak ada antrean transaksi per user/deduplikasi message ID pada jalur ini.
4. `handler.js:99–125` menentukan `JID_USER` dan membuat akun minimal. `138` menghitung premium sekali. `161` menginisialisasi biaya sementara; `168–188` memanggil initializer `lib/database.js` berdasarkan `m.sender`.
5. Dispatcher `handler.js:232–293` menjalankan `all`/`before`; `363` mengecek saldo, `396` menunggu plugin, `397` menetapkan biaya, `439–441` menambah EXP dan memotong limit dalam finally. `userData` diberikan sebagai referensi mutable, bukan snapshot/service.
6. `lib/database.js:9,159–170`: definisi/default limit dan penambahan field. `lib/print.js:55–86`: pembacaan identitas/saldo untuk log.
7. `main.js:99–108`: flush snapshot setiap 2 detik. `main.js:293–333`: reset harian dan write tambahan.

### 3.2 Semua plugin yang membaca/menulis saldo user

`R` = baca, `W` = tulis, `I` = inisialisasi. Baris computed key tetap dimasukkan walaupun tidak mengandung `.limit` literal.

| File | Baris | Akses dan fungsi |
|---|---|---|
| `plugins/_antierror.js` | 11,31–34 | R/W clamp saldo. |
| `plugins/_claim-limit.js` | 2,6,8,15–17,21 | R/W reward `user[reward]`, reward limit 10; `lastclaim`. |
| `plugins/claimredeem.js` | 2,4,25–32 | R/W saldo dan cooldown redeem; baca konfigurasi root `redeem.limit`. |
| `plugins/game-susunkata_ans.js` | 12–16 | W reward +1 dari before hook. |
| `plugins/levelup.js` | 14,31–41 | R/W bonus milestone level. |
| `plugins/main-daftar.js` | 27–30 | I akun limit 10 jika belum ada. |
| `plugins/owner-addlimit.js` | 4–20 | I/R/W top-up. |
| `plugins/owner-addprem.js` | 18–27 | I limit 10 saat membuat akun premium. |
| `plugins/owner-cheat.js` | 5 | W set limit 9999. |
| `plugins/resetlimit.js` | 2–5 | W seluruh user. |
| `plugins/rpg-airdrop.js` | 6–8,26,30–38 | R/W reward via alias `u`. |
| `plugins/rpg-buy.js` | 10,41,76–77,119–131 | R/W beli/jual `user[item]` untuk item `limit`. |
| `plugins/rpg-claim.js` | 4,17,27–29 | I/R/W daily reward +5. |
| `plugins/rpg-event.js` | 108–141, khususnya 117,124 | R/W bonus hasil world event. |
| `plugins/rpg-freelimit.js` | 2–10 | R/W bonus +5 jika limit kosong dan cooldown lewat. |
| `plugins/rpg-mirror.js` | 3,63–65 | R/W bonus acak +1. |
| `plugins/rpg-quest.js` | 3,46–64 | R/W bonus quest +1. |
| `plugins/rpg-reedem.js` | 15–29 | R/W kode harian statis +25. |
| `plugins/rpg-shop.js` | 4–5,93–94,186–187,229–241 | R/W beli/jual computed key, implementasi kedua. |
| `plugins/rpg-transfer.js` | 5,56–66 | R/W `senderData[item]` dan `receiverData[item]`. |
| `plugins/info-toplimit.js` | 2–4,12 | R agregasi/ranking. |
| `plugins/main-limit.js` | 10,20–25,37 | R saldo dan status premium. |
| `plugins/menu.js` | 29,34 | R saldo; baris 50,77,219 adalah metadata menu/biaya, bukan saldo tambahan. |
| `plugins/rpg-inventory.js` | 2,28 | R inventaris. |
| `plugins/rpg-leaderboard.js` | 19,28–44 | R dari salinan data dan computed key `v[type]`. |
| `plugins/rpg-profile.js` | 11,25,28–37,53 | R lewat destructuring. |
| `plugins/xp-profile.js` | 11,21,28 | R saldo/premium. |

Total jalur plugin saldo tetap: **27 file**, terdiri dari **20 penulis/inisialisator** dan **7 pembaca**. Penghapusan keseluruhan akun adalah jalur tambahan: `plugins/owner-deluser.js:28` menghapus juga limit dan field lain, sehingga harus mengikuti penguncian yang sama bila kelak direfactor.

Jalur pendukung: `plugins/set-redeem.js:16–24,34` menulis/membaca konfigurasi reward, bukan saldo; `plugins/_premium.js:4–12` mengubah premium; `_role.js:133`, `rpg-role.js:74` menimpa role. `rpg-collect.js:3–11` dan `rpg-gajian.js:2–11` mengubah cooldown bersama, tidak langsung menambah limit. `owner-getdb.js:4–5` dan `backup.js:5–15` membaca seluruh berkas JSON termasuk limit untuk ekspor/backup, bukan mutasi saldo.

### 3.3 Metadata biaya seluruh plugin

Lampiran berisi semua deklarasi biaya dengan barisnya, termasuk metadata `false`. Ada **307 deklarasi pada 307 file**, **223 bernilai nonnol/true**, dan **84 false**. Hitungan mencakup metadata `ai-hutao.js` yang sintaksnya rusak; bukan hitungan plugin aktif runtime. `bratcolor.js` memakai nama fungsi `hilman`, `tohijab.js` memakai `handlerHijab`, keduanya tetap metadata.

Tidak ditemukan assignment `m.limit` di sumber plugin yang dipindai. Tidak ditemukan penulis saldo tetap yang sekaligus mendeklarasikan metadata biaya nonnol. Karena itu **tidak ada bukti debit ganda eksplisit plugin + handler** pada jalur tersebut. Dua plugin shop berbagi command `buy|sell`, tetapi `handler.js:424` berhenti setelah satu plugin; duplikasi implementasi bukan bukti keduanya dieksekusi untuk satu pesan. Urutan pemilihan dapat berubah karena hot reload menyortir plugin (`main.js:280`).

`options.limit` pada `sticker-fstik.js`, parameter pagination URL, variabel batas loop spamtag, ikon `config.js`, dan `speed.py` bukan saldo user. Akses administratif arbitrer `owner-exec2.js:36–39`/`owner-exec.js:8` dapat melewati helper apa pun; itu batas kepercayaan owner, bukan transaksi limit bernama yang bisa dipetakan statis.

## 4. Temuan, sebab, dan dampak

### F01 — Kritis: finally merusak saldo/EXP pada pesan yang seharusnya diabaikan

**Lokasi:** `handler.js:80–83,149–155,160–161,429–441`.

`return` di dalam try tetap menjalankan finally. Beberapa filter berjalan sebelum `m.exp=0` dan `m.limit=false`. Jika record sender sudah ada, `user.exp += undefined` dan `user.limit -= undefined * 1` menghasilkan `NaN`. JSON mengubahnya menjadi `null`. Probe terhadap fungsi handler aktual dengan pesan `key.fromMe:true` mereproduksi kedua `NaN`, tanpa menjalankan dispatch atau jaringan. `isNaN(null)` bernilai false sehingga jalur sanitasi berikutnya pun tidak memulihkan nilai tersebut secara andal. Ini bukan masalah antrean file; ini cacat alur kontrol.

### F02 — Tinggi: check–await–debit tidak atomik dan tanpa reservasi

**Lokasi:** `main.js:208,226`; `handler.js:363,396–397,439–441`.

Dua invocation dapat melihat saldo 1, keduanya lolos biaya 1, menunggu plugin, lalu sama-sama menyelesaikan sehingga saldo menjadi -1. Operasi `-=` sinkron dalam satu tick bukan read/write paralel CPU; race ada pada jarak pemeriksaan dan penyelesaian yang mengandung await. Clamp `_antierror.js:31–34` pada pesan lain hanya menutupi saldo negatif, bukan membatalkan kerja gratis atau mengembalikan invariant transaksi. Model ekspresi sumber mereproduksi 2 admission dari saldo 1. Belum diuji lewat trafik WhatsApp live.

Reset juga bisa berjalan ketika plugin sedang await: debit yang diputuskan sebelum pergantian hari baru diterapkan pada saldo setelah reset. Aturan epoch transaksi belum didefinisikan.

### F03 — Tinggi: identitas PN/LID tidak tunggal

**Lokasi:** `handler.js:99–105,120–125,173–174,383,432–441`; `lib/database.js:159–170`; `lib/simple.js:1296–1303`.

Handler memakai `JID_USER` hasil resolusi untuk cek/debit, tetapi `m.sender` tetap identitas mentah. Getter sender hanya decode JID, bukan melakukan lookup PN yang sama. Inisialisasi lengkap dan mayoritas reward/shop/transfer memakai `m.sender`; LID tidak diinisialisasi oleh guard PN. Akibatnya saldo yang dicek, diberikan hadiah, ditampilkan, dan dipotong bisa berbeda atau record tidak ada. `_alert.js:10–11` dapat menambahkan `{}` untuk JID mentah. Finally mengulang lookup, sehingga bila hasil mapping berubah/gagal di antara await, akun settlement juga berpotensi berbeda. Ini risiko kondisi pemetaan LID, bukan bukti semua pesan saat ini terbelah.

### F04 — Tinggi: premium kedaluwarsa, role dan permanen tidak konsisten

**Lokasi:** `handler.js:138,336,363,397`; `main.js:322`; `_premium.js:9–12`; `owner-addprem.js:24,38–61,77–78`; `_role.js:133`; `rpg-role.js:74`; `main-limit.js:20`; `rpg-profile.js:25`; `menu.js:34`.

- Handler menganggap timestamp positif sebagai premium meskipun sudah lewat; UI limit/profile membandingkan timestamp dengan waktu sekarang.
- Cleanup hanya berlaku bila role persis `Premium user`, sedangkan addprem tidak mengaturnya dan sistem RPG menimpanya.
- `isPrems` dihitung sebelum before-hook cleanup, lalu disimpan untuk dispatch yang sama.
- Reset menganggap `premium:true` ATAU `premiumTime>0` cukup untuk melewati reset; itu berbeda lagi dari dispatcher.
- Premium permanen ditulis sebagai `Infinity`; round-trip JSON menghasilkan `premiumTime:null` tetapi `premium:true` tetap. Sesudah restart pengguna dapat ditagih oleh handler namun dilewati reset.

### F05 — Tinggi: dua mekanisme reset tidak mempunyai kebijakan tunggal/catch-up

**Lokasi:** `main.js:293–333`; `plugins/resetlimit.js:2–6`.

- Auto: polling 60 detik, hanya jendela tepat menit 00:00 Asia/Jakarta, set 50, skip premium, marker tanggal root.
- Manual: default 25, berlaku seluruh pengguna termasuk premium, tidak memperbarui marker.
- Menimpa `limit` menghapus akumulasi reward/pembelian/transfer karena semuanya berbagi satu saldo. Apakah ini disengaja harus diputuskan pemilik; tidak boleh diam-diam memisahkan saldo dengan field baru.
- Bot offline/terblokir event-loop selama menit itu tidak melakukan catch-up; startup siang hari tidak mengejar reset terlewat.
- Marker ditulis dalam memori sebelum write berhasil; jika write gagal, log tetap menyatakan sukses dan percobaan berikutnya pada hari itu dilewati. Ini bukan transaksi durabel.
- `total` dimulai dari 50 (`main.js:315`), sehingga jumlah reset di log selalu dilebihkan 50.
- Loop reset sendiri sinkron, tanpa await per user, jadi tidak tepat menyebut loopnya saling interleave di tengah setiap assignment. Konflik terjadi dengan pekerjaan async yang melintasi batas reset/manual reset/epoch.

`backup.js` bukan reset tambahan. Ia membaca file terjadwal tengah malam tanpa timezone eksplisit, tanpa flush-before-backup dan tanpa guard/dispose hot reload. Dalam instalasi audit `require.resolve('node-cron')` gagal (`MODULE_NOT_FOUND`), sehingga jangan mengandalkan backup ini sedang aktif. Scheduler reset utama memakai `setInterval`, tidak bergantung pada node-cron.

### F06 — Tinggi: reward berulang akibat await sebelum cooldown/finalisasi

**Lokasi:** `rpg-airdrop.js:7–8,20–38`; `rpg-event.js:72–80,114–141`.

Airdrop memeriksa cooldown lalu await kirim file sebelum memberi reward/menulis `lastclaim`. Dua request lolos sebelum write cooldown. Probe sumber aktual dengan gate `sendFile` dan random deterministik menghasilkan 2 admission dan kredit total 20 dari dua reward 10.

World event memberi bonus/money/EXP sebelum await kirim hasil, tetapi menghapus event baru sesudahnya. Request join lain dapat memanggil finish lagi ketika HP sudah habis; kegagalan kirim pun membiarkan event tetap ada setelah pembayaran. Probe sumber aktual dengan gate `sendMessage` menghasilkan 2 finalisasi dan bonus limit 2 untuk event yang sama. Ini reproduksi offline, bukan pengamatan pesan live.

Sebaliknya, `rpg-claim.js:25–29` dan `rpg-quest.js:53–64` menyelesaikan guard/penanda/reward tanpa await di antaranya. Jangan menuduh semua `+=` otomatis mengalami lost update dalam satu proses Node.

### F07 — Tinggi: transfer tidak atomik dan dapat kehilangan saldo

**Lokasi:** `rpg-transfer.js:5,48–66`.

Sender dipotong sebelum keberadaan penerima divalidasi. Jika record penerima tidak ada, akses `receiverData[item]` melempar TypeError setelah debit. Probe aktual: saldo sender 10 menjadi 7 ketika transfer 3 gagal. Tidak ada rollback. Validasi `parseInt` juga tidak menegakkan `Number.isSafeInteger`, dan tidak ada resolusi identitas PN/LID penerima yang sama dengan handler.

### F08 — Tinggi: skema longgar, coercion dan top-up tidak tervalidasi

**Lokasi:** `handler.js:120–128`; `lib/database.js:166–170`; `owner-addlimit.js:6,19–20`; `_antierror.js:31–34`; `set-redeem.js:16–23`.

`isNaN` global menerima string numerik/null/boolean sebagai bukan NaN. Operator `+=` pada string menggabungkan teks; probe owner top-up pada saldo string `'10'` ditambah 5 menghasilkan `'105'`. `parseInt(args[1]) || 1000` membuat nol/input tidak valid berubah menjadi 1000 serta menerima nilai negatif. Clamp memilih batas yang melampaui integer aman JavaScript dan tidak menangani NaN/null/tipe objek.

Setter redeem menerima angka negatif atau terlalu besar; jam nonnumerik menghasilkan expiry NaN, sehingga guard expiry berbasis truthiness dilewati. Ini input owner-only, tetapi tetap risiko integritas/operasional. Default lengkap tidak berarti record lama selalu valid/lengkap.

### F09 — Sedang: biaya dikenakan pada return penolakan/error yang ditangkap

**Lokasi:** `handler.js:395–398,441`; `ai-bard.js:6–11,22–24,30`; `downloader-ig.js:9–12,48–57`; `game-susunkata.js:28,35`.

Normal return diperlakukan sebagai keberhasilan billable. Bantuan karena input kosong, sesi game masih aktif, URL tidak valid, dan error API yang ditangkap plugin tetap dapat dikenai biaya. Probe `bard` input kosong + ekspresi penetapan biaya handler menghasilkan biaya 1. Tidak ada hasil terstruktur untuk membedakan sukses, ditolak, no-op, atau gagal. Jika plugin throw sebelum penetapan biaya, biasanya metadata belum disalin; itu pun bukan rollback reward yang sudah ditulis plugin.

### F10 — Sedang: cooldown silang, claimlimit salah flag, dan freelimit buntu

**Lokasi:** `_claim-limit.js:8,13,17,21,27`; `handler.js:237`; `rpg-claim.js:8,29`; `rpg-airdrop.js:8,38`; `rpg-collect.js:7,11`; `rpg-gajian.js:7,11`; `rpg-freelimit.js:3–10`.

- `lastclaim` dibagi oleh cooldown 24 jam, 1 jam, 12 jam dan 45 menit. Satu command menunda command lain; bukan reset harian root.
- `handler.disable=true` tidak dibaca dispatcher yang memeriksa `disabled`; claimlimit tetap memenuhi kondisi pemuatan.
- Batas 20 hanya diperiksa untuk role persis `Free user` dan sebelum penambahan 10; saldo 19 pun bisa menjadi 29 jika kondisi role terpenuhi.
- Formatter cooldown memanggil `.toTimeString()` pada hasil pengurangan number, bukan Date; probe mengonfirmasi TypeError.
- `freelimit` tidak memiliki default sehingga `now - undefined` menjadi NaN dan perbandingan kelayakan selalu false pada user baru; probe memberikan 0 reward.

### F11 — Sedang: redeem berulang dan dua subsistem reward

**Lokasi:** `claimredeem.js:7–32`; `set-redeem.js:18–24`; `rpg-reedem.js:14–29`.

Redeem konfigurasi hanya mempunyai cooldown 5 menit, bukan catatan sekali per user per kode. Kode sama dapat dipakai lagi setelah cooldown sampai expiry. Ini baru pelanggaran bila kebijakan yang diinginkan adalah sekali per kode; kebijakannya perlu dikonfirmasi. `rpg-reedem` terpisah memberi reward kode statis setiap hari dan tidak tunduk pada expiry root redeem. Nilai tertulis EXP/money juga berbeda dari teks balasannya (`rpg-reedem.js:26,29–30`).

### F12 — Tinggi: arbitrase ekonomi dapat dikonversi menjadi limit

**Lokasi:** `rpg-buy.js:10,19,41,50,123–131`; `rpg-shop.js:4–5,31–32,93–94,120–121,233–241`.

Diamond dibeli 500.000 dan dijual 2.500.000, menghasilkan laba 2.000.000 per unit (aritmetika diverifikasi). Money itu bisa dipakai membeli limit seharga 9.999. Ini bukan race database, tetapi dapat terlihat seperti saldo terus bertambah tidak wajar. Kedua implementasi memiliki konflik harga yang sama. Jangan mengubah harga pada tahap audit.

### F13 — Tinggi: penanganan error baca dapat menimpa data; durabilitas belum tegas

**Lokasi:** `main.js:40–64,99–108,328`; adapter terpasang `node_modules/lowdb/lib/adapters/JSONFile.js:19–29`, `TextFile.js:22–36`, `node_modules/steno/lib/index.js:35–77`.

**Koreksi penting:** adapter file terpasang sudah memakai Steno dengan lock/antrean per Writer, coalescing snapshot terbaru dan temp-file + rename. Tidak tepat menyimpulkan JSON pasti korup hanya karena dua `db.write()` async bersamaan. Antrean fisik ini **bukan lock transaksi saldo user**, bukan proteksi multiproses dan bukan jaminan idempotensi.

Risiko yang tetap ada:

- `db.read().catch(console.error)` tidak membatalkan startup pada JSON invalid/error baca; sesudahnya root default dapat dipakai dan periodic write menimpa berkas lama dengan data kosong. Risiko ini dibuktikan alur sumber, **tidak diuji dengan merusak DB asli**.
- Mutation/reward dibalas sukses sebelum flush interval; crash sebelum flush dapat kehilangan perubahan. Tidak ada drain shutdown/fail-closed transaksi pada jalur aktif yang diperiksa.
- Write failure hanya dilog; caller/reset masih bisa melaporkan sukses.
- Interval async bisa overlap bila storage lambat; Steno menanganinya di layer file per instance, bukan secara logis untuk transaksi.
- Dua proses/dua Writer dengan path relatif sama dapat berkonflik; deployment saat ini tidak diverifikasi memiliki proses ganda. `index.js` membuat satu worker dalam alur normal dan Docker mendefinisikan satu service. Jangan mengklaim multiproses sudah terjadi.

## 5. Rancangan UserService / DatabaseHelper — belum diimplementasikan

### 5.1 Batas arsitektur

`DatabaseHelper` menjadi pemilik tunggal pemuatan/persistensi state; `UserService` satu-satunya pintu operasi user/limit. Nama modul dan API berikut adalah **rancangan**, bukan file/fitur yang sudah dibuat.

1. **Identitas tunggal:** resolve PN/LID sekali pada ingress; simpan identitas kanonis dalam konteks request. Gunakan identitas yang sama untuk initializer, otorisasi, plugin, display, reward, transfer dan settlement. Jangan mengganti suffix LID menjadi PN tanpa bukti mapping. Rekonsiliasi duplikat lama memerlukan rencana tersendiri, bukan penghapusan otomatis.
2. **Preservasi skema:** factory memakai seluruh default `lib/database.js`, menambahkan hanya field hilang sesuai kontrak yang disetujui. Tidak merekonstruksi record dari whitelist minimal. Unknown fields/nested state/JID lama dipertahankan. Field salah tipe menghasilkan error/quarantine diagnostik; jangan otomatis memberi saldo default.
3. **Snapshot read-only:** plugin/UI menerima snapshot/DTO atau API terbatas, bukan objek user mutable. Adapter kompatibilitas metadata limit lama dipertahankan selama migrasi.
4. **Validasi numerik:** jumlah limit harus number, finite, safe integer, dan sesuai tanda operasi; tidak menerima coercion string/boolean/null. Kredit positif, debit positif, saldo nonnegatif. Penyesuaian owner negatif hanya lewat API adjustment khusus dengan alasan/audit.
5. **Single writer:** semua command, hook, reward, shop, transfer, reset dan penghapusan user harus masuk service. Selama satu jalur masih memutasi langsung, jaminan transaksi belum lengkap.

### 5.2 Kontrak API usulan

| API konseptual | Kontrak |
|---|---|
| `resolveIdentity(message)` | Return identitas kanonis terverifikasi dan identitas sumber; tidak menulis user duplikat. |
| `ensureUser(jid)` / `getSnapshot(jid)` | Additive initialization penuh; read snapshot terisolasi; validasi tanpa rename/drop data. |
| `getEntitlement(jid, now)` | Satu aturan owner/premium/expiry/permanen, terpisah dari role RPG. Semua UI/reset/dispatcher memakai hasil sama. |
| `reserveLimit(jid, cost, operationId)` | Check saldo + debit/reservasi dalam satu critical section sebelum pekerjaan async. Hanya satu admission per ID operasi. |
| `commitLimit(token)` / `refundLimit(token, reason)` | Idempotent dan tepat satu kali; refund mengikuti aturan epoch reset yang telah diputuskan, bukan menambahkan saldo membabi buta. |
| `creditLimit(jid, amount, reason, operationId)` | Kredit tervalidasi serta deduplikasi reward yang sama. |
| `claimReward(jid, kind, operationId, now)` | Check cooldown + tandai claimed + perubahan limit/money/EXP dalam satu transaksi; memetakan field lama secara eksplisit. |
| `transferLimit(from, to, amount, operationId)` | Pastikan kedua record/identitas valid sebelum debit; dua perubahan satu commit atau tidak sama sekali. |
| `exchangeResource(jid, trade, operationId)` | Shop memperbarui money dan limit dalam satu transaksi tervalidasi; aturan harga dikonfirmasi terpisah. |
| `adjustLimit(jid, adjustment, reason)` | Top-up/reset owner dengan otorisasi dan audit yang jelas. |
| `resetLimitsIfDue(now, mode)` | Satu kebijakan reset untuk scheduler/manual, timezone tetap, idempotensi per tanggal, catch-up dan konflik operasi berjalan ditentukan eksplisit. |
| `deleteUser(jid, operationId)` | Tidak boleh berinterleave dengan reservasi/transfer/credit pada record sama. |
| `flush()` / `drainAndClose()` | Antrean persistensi tunggal, error ditangani nyata, startup gagal aman saat read invalid, flush saat shutdown. |

### 5.3 Locking, atomicity, reset dan persistensi

Untuk lowdb satu proses, pilihan paling mudah diaudit adalah **antrean transaksi state global singkat**: setiap perubahan terkait saldo/cooldown/root marker disiapkan pada draft terisolasi, seluruh invariant diperiksa, lalu satu commit. Jangan menunggu API WhatsApp/downloader ketika memegang lock state. Jika throughput menuntut lock per-user, multi-user transfer memakai urutan kunci deterministik; reset memerlukan exclusive barrier dan urutan lock yang terdokumentasi agar tidak deadlock.

Pekerjaan async memakai reserve → jalankan efek eksternal → commit/refund. Kegagalan/timeout/no-op harus memiliki hasil terstruktur. Message ID + identitas + namespace operasi digunakan untuk deduplikasi; finalisasi world event juga memakai identitas event. Runtime lock/registry harus singleton yang tahan reload, dengan disposal scheduler lama; jangan membuat antrean baru setiap import plugin.

**Batas preservasi skema:** reservasi, operation log, per-command cooldown baru, epoch dan histori redeem tidak boleh langsung ditambahkan ke `database.json` bila kontrak skema harus identik. Registry di memori tidak mengubah skema, tetapi tidak bertahan restart. Jaminan idempotensi/recovery lintas restart memerlukan jurnal/sidecar terpisah atau perubahan format yang mendapat persetujuan. Jurnal dan snapshot juga membutuhkan protokol recovery atomik; dua file yang ditulis berurutan saja bukan transaksi. Jangan menjanjikan exactly-once lintas crash hanya dengan mutex dalam memori.

Marker tanggal root `lastReset` sudah merupakan perilaku kode lama, bukan field baru usulan. Reset harus menghitung due berdasarkan tanggal WIB, termasuk restart setelah 00:00, dan melakukan perubahan saldo + marker sebagai satu commit. Marker dianggap berhasil hanya jika commit durabel berhasil. Pisahkan keputusan reset otomatis dari manual adjustment: apakah manual mengonsumsi marker harian perlu diputuskan, bukan diasumsikan.

Pengembalian dana lintas hari memerlukan aturan epoch: refund reservasi kemarin setelah reset hari ini tidak boleh menggelembungkan jatah harian atau membuang limit berbayar. Karena saldo lama hanya satu angka, pemisahan saldo harian/berbayar tidak dapat dijanjikan tanpa sumber rekonsiliasi dan persetujuan skema/policy.

Untuk multiproses di masa depan, mutex Node lokal tidak cukup. Gunakan satu pemilik writer dengan IPC atau backend transaksional setelah keputusan arsitektur/migrasi disetujui. Migrasi database bukan bagian audit ini.

### 5.4 Keputusan yang memerlukan konfirmasi sebelum refactor

- Default user baru: 10 atau 20; reset 25 atau 50; UI 1000 atau nilai kebijakan lain.
- Reset mengganti saldo atau menambah/top-up; nasib limit yang dibeli, ditransfer dan diperoleh sebagai reward.
- Apakah owner/premium dilewati; cara menyatakan premium permanen yang aman untuk JSON tanpa mengganti nama field.
- Billing saat input invalid, API gagal, timeout, hasil parsial, session input dan command no-op.
- Apakah cooldown `lastclaim` sengaja dibagi; pemisahan semantik tidak boleh menambah field diam-diam.
- Redeem sekali per kode atau boleh berulang tiap cooldown; penyimpanan histori bila perlu.
- Reset manual memengaruhi marker harian atau tidak; catch-up hanya hari berjalan atau akumulasi beberapa hari.
- Apakah jurnal sidecar diizinkan demi recovery durable tanpa mengubah skema JSON lama.

### 5.5 Urutan implementasi sesudah persetujuan

1. Bekukan kontrak/policy, buat backup terverifikasi dan regression fixture non-PII; jangan deploy refactor sebelum gate ini.
2. Perbaiki jalur early-finally/validasi dan satukan identitas/factory; uji preservasi seluruh field.
3. Pasang service singleton + reserve/commit/refund dan hasil terstruktur dispatcher; larang debit langsung kedua.
4. Migrasikan semua 20 penulis/inisialisator, 7 pembaca, initializer, reward hook, shop/transfer/reset/deletion dan konfigurasi reward yang relevan; metadata plugin tetap kompatibel.
5. Satukan reset/premium/cooldown, tambah failure handling/persistensi/shutdown sesuai kebijakan yang disetujui.
6. Verifikasi race, failure injection, reload dan preservasi state sebelum uji terbatas WhatsApp; baru deploy setelah persetujuan.

## 6. Verifikasi yang dijalankan dan batasnya

**12 probe lulus**, dengan assertion pada kondisi bug/perilaku saat ini (bukan berarti aplikasi bebas bug):

| Probe | Hasil nyata |
|---|---|
| Transfer aktual, penerima tidak ada | TypeError setelah saldo 10 → 7. |
| Freelimit aktual, field waktu belum ada | Reward 0; perbandingan NaN tidak memenuhi syarat. |
| Claimlimit aktual, cooldown aktif | TypeError formatter waktu. |
| Reset manual aktual | Free dan premium sama-sama 25; marker lama tidak berubah. |
| Top-up aktual, saldo string | `'10' + 5` tersimpan sebagai `'105'`. |
| Airdrop aktual dengan gate kirim mock | Dua command lolos, kredit limit total 20. |
| World event aktual dengan gate kirim mock | Dua finish event yang sama, bonus limit total 2. |
| Bard input kosong + ekspresi billing handler | Normal return tetap menghasilkan biaya 1. |
| Aritmetika harga shop | Buy 500.000, sell 2.500.000, laba 2.000.000. |
| Round-trip JSON premium permanen | Infinity menjadi null. |
| Model check–await–debit dispatcher | Saldo 1 mengizinkan dua command; saldo akhir -1. |
| Fungsi handler aktual, filter pesan sendiri | Limit dan EXP menjadi NaN, JSON limit menjadi null. |

Probe handler diekstrak tanpa import entrypoint; `import.meta.url` diganti string fixture agar dapat diparse dalam VM. Cabang print dinamis gagal di catch yang sudah ada; tidak ada module aplikasi/jaringan yang dijalankan. Probe plugin menghapus deklarasi import/export untuk evaluasi terisolasi, menyediakan mock yang eksplisit; file produksi tidak disunting.

`node --check plugins/ai-hutao.js` dan `node --check plugins/downloader-all.js` gagal seperti tercatat, bukan test yang dinyatakan lulus. Parser awal Acorn dependency v7 tidak mendukung semua sintaks modern; audit diulang menggunakan Acorn modern bawaan Node, sehingga error parser lama tidak dianggap bug produksi.

Suite `npm test`, startup bot, command owner dan perubahan tanggal mesin tidak dijalankan: itu tidak diperlukan untuk audit read-only dan berpotensi menulis artefak/memulai efek samping. Belum diuji: trafik nyata, midnight end-to-end, disk-full/restart recovery, dan deployment multiproses.

**Integritas:** baseline SHA-256 seluruh 850 berkas proyek di luar folder volatile/dependency direkam sebelum audit; pemeriksaan akhir harus menunjukkan tidak ada perubahan/penghapusan pada berkas tersebut, termasuk `database.json`, dan satu tambahan proyek saja: laporan ini. Perubahan Git yang sudah ada sebelum audit (`handler.js`, library sticker, `main.js`, `package.json`, plugin sticker serta file test untracked) adalah perubahan pengguna yang dipertahankan, bukan hasil audit.

**Gerbang akhir:** tidak ada kode refactor yang ditulis. Implementasi menunggu konfirmasi pemilik.

## Lampiran A — Default initializer lengkap, nama dan nilai persis

Sumber `lib/database.js:4–139`. Ini dokumentasi deklarasi, bukan objek yang menggantikan record lama. Ekspresi `name` dipertahankan literal.

| Field user | Nilai default / ekspresi | Baris sumber |
|---|---|---|
| `name` | `global.db.data.users?.[m.sender]?.name || m.name` | 5 |
| `exp` | `0` | 6 |
| `money` | `0` | 7 |
| `level` | `1` | 8 |
| `limit` | `20` | 9 |
| `age` | `-1` | 10 |
| `regTime` | `-1` | 11 |
| `afk` | `-1` | 12 |
| `afkReason` | `''` | 13 |
| `warn` | `0` | 14 |
| `role` | `'Newbie'` | 15 |
| `premium` | `false` | 16 |
| `premiumTime` | `0` | 17 |
| `registered` | `false` | 18 |
| `banned` | `false` | 19 |
| `autolevelup` | `false` | 20 |
| `bibitapel` | `0` | 23 |
| `bibitjeruk` | `0` | 24 |
| `bibitdurian` | `0` | 25 |
| `bibitmangga` | `0` | 26 |
| `bibitpisang` | `0` | 27 |
| `apel` | `0` | 30 |
| `jeruk` | `0` | 31 |
| `durian` | `0` | 32 |
| `mangga` | `0` | 33 |
| `pisang` | `0` | 34 |
| `banteng` | `0` | 37 |
| `harimau` | `0` | 38 |
| `gajah` | `0` | 39 |
| `kambing` | `0` | 40 |
| `panda` | `0` | 41 |
| `buaya` | `0` | 42 |
| `kerbau` | `0` | 43 |
| `sapi` | `0` | 44 |
| `monyet` | `0` | 45 |
| `babihutan` | `0` | 46 |
| `babi` | `0` | 47 |
| `ayam` | `0` | 48 |
| `ikan` | `0` | 51 |
| `lele` | `0` | 52 |
| `nila` | `0` | 53 |
| `bawal` | `0` | 54 |
| `udang` | `0` | 55 |
| `paus` | `0` | 56 |
| `kepiting` | `0` | 57 |
| `sword` | `0` | 60 |
| `pickaxe` | `0` | 61 |
| `axe` | `0` | 62 |
| `fishingrod` | `0` | 63 |
| `armor` | `0` | 64 |
| `atm` | `0` | 65 |
| `sworddurability` | `0` | 68 |
| `pickaxedurability` | `0` | 69 |
| `axedurability` | `0` | 70 |
| `fishingroddurability` | `0` | 71 |
| `armordurability` | `0` | 72 |
| `fullatm` | `0` | 73 |
| `potion` | `0` | 76 |
| `string` | `0` | 77 |
| `wood` | `0` | 78 |
| `rock` | `0` | 79 |
| `coal` | `0` | 80 |
| `iron` | `0` | 81 |
| `diamond` | `0` | 82 |
| `emerald` | `0` | 83 |
| `trash` | `0` | 84 |
| `common` | `0` | 85 |
| `uncommon` | `0` | 86 |
| `mythic` | `0` | 87 |
| `legendary` | `0` | 88 |
| `ayambakar` | `0` | 91 |
| `ayamgoreng` | `0` | 92 |
| `oporayam` | `0` | 93 |
| `gulaiayam` | `0` | 94 |
| `steak` | `0` | 95 |
| `rendang` | `0` | 96 |
| `babipanggang` | `0` | 97 |
| `ikanbakar` | `0` | 98 |
| `lelebakar` | `0` | 99 |
| `nilabakar` | `0` | 100 |
| `bawalbakar` | `0` | 101 |
| `udangbakar` | `0` | 102 |
| `pausbakar` | `0` | 103 |
| `kepitingbakar` | `0` | 104 |
| `lastadventure` | `0` | 107 |
| `lastbansos` | `0` | 108 |
| `lastberburu` | `0` | 109 |
| `lastdagang` | `0` | 110 |
| `lastduel` | `0` | 111 |
| `lastrampok` | `0` | 112 |
| `lastmining` | `0` | 113 |
| `lastnebang` | `0` | 114 |
| `lastnguli` | `0` | 115 |
| `lastclaim` | `0` | 116 |
| `lastweekly` | `0` | 117 |
| `lastmonthly` | `0` | 118 |
| `lastenergy` | `0` | 119 |
| `health` | `100` | 122 |
| `maxhealth` | `100` | 123 |
| `stamina` | `100` | 124 |
| `mana` | `50` | 125 |
| `energy` | `100` | 126 |
| `gold` | `0` | 129 |
| `bank` | `0` | 130 |
| `horse` | `0` | 133 |
| `horseexp` | `0` | 134 |
| `bait` | `0` | 137 |
| `fertilizer` | `0` | 138 |

Field tambahan yang hanya ada di data lama tetap harus dipertahankan; default baru tidak menghapusnya. Nested state plugin seperti `dailyQuest`, `dungeons` dan `survival` bersifat dinamis dan tidak boleh direduksi menjadi skema inti.

## Lampiran B — Semua field user yang tersimpan saat audit

Inventaris nama/tipe dari seluruh record snapshot, tanpa JID, nama pengguna atau isi pribadi. Jumlah record yang memiliki field ditampilkan; ketiadaan field lain bukan izin menghapusnya dari kode/rekaman masa depan.

| Field | Tipe tersimpan | Record pemilik field | Ada default initializer |
|---|---|---|---|
| `afk` | number | 3 | ya |
| `afkReason` | string | 3 | ya |
| `age` | number | 3 | ya |
| `anggur` | number | 3 | tidak |
| `apel` | number | 3 | ya |
| `armor` | number | 3 | ya |
| `armordurability` | number | 3 | ya |
| `atm` | number | 3 | ya |
| `autolevelup` | boolean | 3 | ya |
| `ayam` | number | 3 | ya |
| `ayam_goreng` | number | 3 | tidak |
| `babi` | number | 3 | ya |
| `babihutan` | number | 3 | ya |
| `bacon` | number | 3 | tidak |
| `banReason` | string | 3 | tidak |
| `bank` | number | 3 | ya |
| `banned` | boolean | 3 | ya |
| `banteng` | number | 3 | ya |
| `bibitanggur` | number | 3 | tidak |
| `bibitapel` | number | 3 | ya |
| `bibitjeruk` | number | 3 | ya |
| `bibitmangga` | number | 3 | ya |
| `bibitpisang` | number | 3 | ya |
| `botol` | number | 3 | tidak |
| `buaya` | number | 3 | ya |
| `buntal` | number | 3 | tidak |
| `cat` | number | 3 | tidak |
| `catexp` | number | 3 | tidak |
| `catlastfeed` | number | 3 | tidak |
| `centaur` | number | 3 | tidak |
| `centaurexp` | number | 3 | tidak |
| `centaurlastfeed` | number | 3 | tidak |
| `chip` | number | 3 | tidak |
| `common` | number | 3 | ya |
| `cumi` | number | 3 | tidak |
| `diamond` | number | 3 | ya |
| `dogexp` | number | 3 | tidak |
| `doglastfeed` | number | 3 | tidak |
| `dory` | number | 3 | tidak |
| `dragon` | number | 3 | tidak |
| `dragonexp` | number | 3 | tidak |
| `dragonlastfeed` | number | 3 | tidak |
| `emerald` | number | 3 | ya |
| `energy` | number | 3 | ya |
| `exp` | number | 3 | ya |
| `fishingrod` | number | 3 | ya |
| `fishingroddurability` | number | 3 | ya |
| `fox` | number | 3 | tidak |
| `foxexp` | number | 3 | tidak |
| `foxlastfeed` | number | 3 | tidak |
| `fullatm` | number | 3 | ya |
| `gajah` | number | 3 | ya |
| `gandum` | number | 3 | tidak |
| `garam` | number | 3 | tidak |
| `gelas` | number | 3 | tidak |
| `gold` | number | 3 | ya |
| `griffin` | number | 3 | tidak |
| `griffinexp` | number | 3 | tidak |
| `griffinlastfeed` | number | 3 | tidak |
| `gurita` | number | 3 | tidak |
| `harimau` | number | 3 | ya |
| `health` | number | 3 | ya |
| `hiu` | number | 3 | tidak |
| `horse` | number | 3 | ya |
| `horseexp` | number | 3 | ya |
| `horselastfeed` | number | 3 | tidak |
| `iron` | number | 3 | ya |
| `jeruk` | number | 3 | ya |
| `kaleng` | number | 3 | tidak |
| `kambing` | number | 3 | ya |
| `kardus` | number | 3 | tidak |
| `kepiting` | number | 3 | ya |
| `kerbau` | number | 3 | ya |
| `kyubi` | number | 3 | tidak |
| `kyubiexp` | number | 3 | tidak |
| `kyubilastfeed` | number | 3 | tidak |
| `lastadventure` | number | 3 | ya |
| `lastbansos` | number | 3 | ya |
| `lastberkebon` | number | 3 | tidak |
| `lastclaim` | number | 3 | ya |
| `lastdagang` | number | 3 | ya |
| `lastduel` | number | 3 | ya |
| `lastdungeon` | number | 3 | tidak |
| `lastgift` | number | 3 | tidak |
| `lasthackbank` | number | 3 | tidak |
| `lasthourly` | number | 3 | tidak |
| `lasthunt` | number | 3 | tidak |
| `lastkill` | number | 3 | tidak |
| `lastmining` | number | 3 | ya |
| `lastmisi` | number | 3 | tidak |
| `lastmonthly` | number | 3 | ya |
| `lastnebang` | number | 3 | ya |
| `lastrampok` | number | 3 | ya |
| `lastsda` | number | 3 | tidak |
| `lastwar` | number | 3 | tidak |
| `lastweekly` | number | 3 | ya |
| `legendary` | number | 3 | ya |
| `level` | number | 3 | ya |
| `limit` | number | 3 | ya |
| `lion` | number | 3 | tidak |
| `lionexp` | number | 3 | tidak |
| `lionlastfeed` | number | 3 | tidak |
| `lobster` | number | 3 | tidak |
| `lockBankCD` | number | 3 | tidak |
| `lumba` | number | 3 | tidak |
| `makanan` | number | 3 | tidak |
| `mangga` | number | 3 | ya |
| `minyak` | number | 3 | tidak |
| `money` | number | 3 | ya |
| `monyet` | number | 3 | ya |
| `mythic` | number | 3 | ya |
| `name` | string | 3 | ya |
| `ojek` | number | 3 | tidak |
| `orca` | number | 3 | tidak |
| `panda` | number | 3 | ya |
| `paus` | number | 3 | ya |
| `pet` | number | 3 | tidak |
| `petfood` | number | 3 | tidak |
| `phonix` | number | 3 | tidak |
| `phonixexp` | number | 3 | tidak |
| `phonixlastfeed` | number | 3 | tidak |
| `pickaxe` | number | 3 | ya |
| `pickaxedurability` | number | 3 | ya |
| `pisang` | number | 3 | ya |
| `plastik` | number | 3 | tidak |
| `polisi` | number | 3 | tidak |
| `potion` | number | 3 | ya |
| `regTime` | number | 3 | ya |
| `registered` | boolean | 3 | ya |
| `rhinoceros` | number | 3 | tidak |
| `rhinocerosexp` | number | 3 | tidak |
| `rhinoceroslastfeed` | number | 3 | tidak |
| `ribs` | number | 3 | tidak |
| `robo` | number | 3 | tidak |
| `robodurability` | number | 3 | tidak |
| `roboexp` | number | 3 | tidak |
| `robolastfeed` | number | 3 | tidak |
| `rock` | number | 3 | ya |
| `roket` | number | 3 | tidak |
| `role` | string | 3 | ya |
| `roti` | number | 3 | tidak |
| `sapi` | number | 3 | ya |
| `sleep` | number | 3 | tidak |
| `steak` | number | 3 | ya |
| `string` | number | 3 | ya |
| `sword` | number | 3 | ya |
| `sworddurability` | number | 3 | ya |
| `taxy` | number | 3 | tidak |
| `trash` | number | 3 | ya |
| `udang` | number | 3 | ya |
| `udang_goreng` | number | 3 | tidak |
| `umpan` | number | 3 | tidak |
| `uncommon` | number | 3 | ya |
| `warn` | number | 3 | ya |
| `wolf` | number | 3 | tidak |
| `wolfexp` | number | 3 | tidak |
| `wolflastfeed` | number | 3 | tidak |
| `wood` | number | 3 | ya |

### Chat dan settings: nama/tipe snapshot serta default

**`chats` (snapshot):**

| Field | Tipe |
|---|---|
| `antiLink` | boolean |
| `antiToxic` | boolean |
| `autoSticker` | boolean |
| `autogpt` | boolean |
| `delete` | boolean |
| `detect` | boolean |
| `expired` | number |
| `isBanned` | boolean |
| `menu` | boolean |
| `nsfw` | boolean |
| `premium` | boolean |
| `premiumTime` | boolean |
| `rpgs` | boolean |
| `sBye` | string |
| `sDemote` | string |
| `sPromote` | string |
| `sWelcome` | string |
| `simi` | boolean |
| `viewonce` | boolean |
| `welcome` | boolean |
**`settings` (snapshot):**

| Field | Tipe |
|---|---|
| `anticall` | boolean |
| `autoread` | boolean |
| `restartDB` | number |
| `restrict` | boolean |
| `self` | boolean |

Default chat `lib/database.js:141–150`: `sWelcome`, `sBye`, `sPromote`, `sDemote` masing-masing string kosong; `isBanned`, `welcome`, `detect`, `delete` masing-masing false. Default settings `152–156`: `public:true`, `autoread:true`, `anticall:true`. Field snapshot seperti `self`, `restartDB`, `restrict`, `rpgs` tetap dipertahankan, bukan direname menjadi `public`/`rpg`.

## Lampiran C — Seluruh metadata biaya plugin dan lokasi baris

Ini akses tidak langsung melalui billing dispatcher, **bukan mutasi saldo langsung**. Metadata false juga dicantumkan agar plugin gratis tidak dikira terlewat. Nilai deklarasi bukan bukti modul berhasil diimport. Syntax error `ai-hutao.js` sudah dicatat.

| Plugin | Baris | Deklarasi |
|---|---|---|
| `plugins/ai-bard.js` | 30 | `handler.limit = true` |
| `plugins/ai-blackbox.js` | 85 | `handler.limit = true` |
| `plugins/ai-bocchi.js` | 124 | `handler.limit = true` |
| `plugins/ai-claila.js` | 52 | `handler.limit = true;` |
| `plugins/ai-dolphin.js` | 20 | `handler.limit = true` |
| `plugins/ai-editimage.js` | 96 | `handler.limit = true` |
| `plugins/ai-elaina.js` | 121 | `handler.limit = true` |
| `plugins/ai-epsilon.js` | 31 | `handler.limit = true` |
| `plugins/ai-felo.js` | 29 | `handler.limit = true` |
| `plugins/ai-flux.js` | 60 | `handler.limit = true` |
| `plugins/ai-gita.js` | 22 | `handler.limit = true` |
| `plugins/ai-gptprompt.js` | 35 | `handler.limit = true` |
| `plugins/ai-hoshino.js` | 129 | `handler.limit = true` |
| `plugins/ai-hutao.js` | 128 | `handler.limit = true` |
| `plugins/ai-hyper.js` | 31 | `handler.limit = false` |
| `plugins/ai-jeeves.js` | 22 | `handler.limit = true` |
| `plugins/ai-kimi.js` | 17 | `handler.limit = true` |
| `plugins/ai-kita.js` | 119 | `handler.limit = true` |
| `plugins/ai-kurumi.js` | 37 | `handler.limit = true` |
| `plugins/ai-nanobana.js` | 55 | `handler.limit = true` |
| `plugins/ai-nijika.js` | 123 | `handler.limit = true` |
| `plugins/ai-openai.js` | 57 | `handler.limit = true` |
| `plugins/ai-powerbrain.js` | 26 | `handler.limit = true` |
| `plugins/ai-public.js` | 26 | `handler.limit = true` |
| `plugins/ai-quilbot.js` | 26 | `handler.limit = true` |
| `plugins/ai-realtime.js` | 30 | `handler.limit = true` |
| `plugins/ai-ryo.js` | 125 | `handler.limit = true` |
| `plugins/ai-text2img.js` | 28 | `handler.limit = true` |
| `plugins/ai-veo.js` | 129 | `handler.limit = true` |
| `plugins/ai-waguri.js` | 121 | `handler.limit = true` |
| `plugins/ai.js` | 85 | `handler.limit = true` |
| `plugins/anilist.js` | 274 | `handler.limit = false;` |
| `plugins/anime-bluearchive.js` | 34 | `handler.limit = true` |
| `plugins/anime-fanart.js` | 18 | `handler.limit = false` |
| `plugins/anime-imagesearch.js` | 52 | `handler.limit = false` |
| `plugins/anime-random.js` | 354 | `handler.limit = true` |
| `plugins/anime-waifu3.js` | 22 | `handler.limit = true` |
| `plugins/animequotes.js` | 56 | `handler.limit = false` |
| `plugins/anyabrat.js` | 42 | `handler.limit = true` |
| `plugins/artinama.js` | 25 | `handler.limit = true` |
| `plugins/ayat-kursi.js` | 21 | `handler.limit = true` |
| `plugins/brat.js` | 44 | `handler.limit = true` |
| `plugins/bratcolor.js` | 58 | `hilman.limit = true` |
| `plugins/brathd.js` | 40 | `handler.limit = true` |
| `plugins/bratvid.js` | 36 | `handler.limit = true` |
| `plugins/cekqr.js` | 50 | `handler.limit = true` |
| `plugins/doa.js` | 30 | `handler.limit = true` |
| `plugins/download-Xhs.js` | 75 | `handler.limit = true;` |
| `plugins/download-yt5so.js` | 74 | `handler.limit = true;` |
| `plugins/downloader-aio.js` | 34 | `handler.limit = true` |
| `plugins/downloader-aio2.js` | 38 | `handler.limit = true` |
| `plugins/downloader-blibili.js` | 129 | `handler.limit = true` |
| `plugins/downloader-capcut.js` | 53 | `handler.limit = false;` |
| `plugins/downloader-douyin.js` | 59 | `handler.limit = true` |
| `plugins/downloader-facebook.js` | 85 | `handler.limit = true;` |
| `plugins/downloader-gdrive.js` | 32 | `handler.limit = true` |
| `plugins/downloader-gitclone.js` | 16 | `handler.limit = true` |
| `plugins/downloader-ig.js` | 57 | `handler.limit = true` |
| `plugins/downloader-igaudio.js` | 69 | `handler.limit = true` |
| `plugins/downloader-igstory.js` | 58 | `handler.limit = true` |
| `plugins/downloader-instatiktok.js` | 74 | `handler.limit = true` |
| `plugins/downloader-mediafire.js` | 50 | `handler.limit = true` |
| `plugins/downloader-play2.js` | 39 | `handler.limit = true` |
| `plugins/downloader-sfile.js` | 21 | `handler.limit = true` |
| `plugins/downloader-soundcloud.js` | 41 | `handler.limit = true` |
| `plugins/downloader-spotify.js` | 40 | `handler.limit = true` |
| `plugins/downloader-spotify2.js` | 51 | `handler.limit = false` |
| `plugins/downloader-threads.js` | 66 | `handler.limit = true` |
| `plugins/downloader-tiktok.js` | 137 | `handler.limit = true` |
| `plugins/downloader-ttmusic.js` | 70 | `handler.limit = true` |
| `plugins/downloader-twitter.js` | 90 | `handler.limit = true;` |
| `plugins/emojigif.js` | 32 | `handler.limit = true` |
| `plugins/fontsearch.js` | 31 | `handler.limit = true` |
| `plugins/fun-alay.js` | 21 | `handler.limit = true` |
| `plugins/fun-kematian.js` | 33 | `handler.limit = false` |
| `plugins/fun-mimpi.js` | 193 | `handler.limit = 1;` |
| `plugins/fun-ramalan.js` | 24 | `handler.limit = false` |
| `plugins/fun-seberapagila.js` | 26 | `handler.limit = false` |
| `plugins/fun-simi.js` | 63 | `handler.limit = true;` |
| `plugins/fun-suratcinta.js` | 40 | `handler.limit = false` |
| `plugins/funcek.js` | 127 | `handler.limit = true` |
| `plugins/game-asahotak-hint.js` | 9 | `handler.limit = true` |
| `plugins/game-caklontong_hint.js` | 12 | `handler.limit = true` |
| `plugins/game-genshinprofile.js` | 51 | `handler.limit = false;` |
| `plugins/game-maths.js` | 82 | `handler.limit = false` |
| `plugins/game-siapakahaku_hint.js` | 12 | `handler.limit = true` |
| `plugins/game-susunkata.js` | 35 | `handler.limit = true` |
| `plugins/game-tebakaml_hint.js` | 11 | `handler.limit = true` |
| `plugins/game-tebakan-hint.js` | 9 | `handler.limit = true` |
| `plugins/game-tebakanime_hint.js` | 11 | `handler.limit = true` |
| `plugins/game-tebakbendera.js` | 97 | `handler.limit = false` |
| `plugins/game-tebakbola.js` | 89 | `handler.limit = false` |
| `plugins/game-tebakff.js` | 89 | `handler.limit = false` |
| `plugins/game-tebakgambar-hint.js` | 9 | `handler.limit = true` |
| `plugins/game-tebakgame_hint.js` | 9 | `handler.limit = true` |
| `plugins/game-tebakjkt.js` | 102 | `handler.limit = false` |
| `plugins/game-tebakkartun.js` | 99 | `handler.limit = false` |
| `plugins/game-tebakkimia.js` | 86 | `handler.limit = false` |
| `plugins/game-tebaklagu.js` | 120 | `handler.limit = false` |
| `plugins/game-tebaklirik_hint.js` | 9 | `handler.limit = true` |
| `plugins/game-tebaklogo_hint.js` | 9 | `handler.limit = true` |
| `plugins/game-tebakmakanan-hint.js` | 9 | `handler.limit = true` |
| `plugins/game-tebaksurah.js` | 121 | `handler.limit = false` |
| `plugins/game-tebaktebakan_hint.js` | 9 | `handler.limit = true` |
| `plugins/game-togel.js` | 75 | `handler.limit = false;` |
| `plugins/gemtts.js` | 153 | `handler.limit = false` |
| `plugins/group-delete.js` | 17 | `handler.limit = false` |
| `plugins/imgprompt.js` | 38 | `handler.limit = true` |
| `plugins/info-bmkggempa.js` | 41 | `handler.limit = false` |
| `plugins/info-callingcode.js` | 37 | `handler.limit = true` |
| `plugins/info-liburnasional.js` | 52 | `handler.limit = false` |
| `plugins/info-listheroml.js` | 134 | `handler.limit = false;` |
| `plugins/info-market.js` | 72 | `handler.limit = true;` |
| `plugins/info-script.js` | 35 | `handler.limit = false` |
| `plugins/info-toplimit.js` | 21 | `handler.limit = false` |
| `plugins/internet-Tafsir.js` | 49 | `handler.limit = false;` |
| `plugins/internet-berita.js` | 55 | `handler.limit = true` |
| `plugins/internet-dafont.js` | 57 | `handler.limit = true` |
| `plugins/internet-gimg.js` | 24 | `handler.limit = true` |
| `plugins/internet-github-trend.js` | 58 | `handler.limit = false;` |
| `plugins/internet-google-img.js` | 40 | `handler.limit = false;` |
| `plugins/internet-kbbi.js` | 28 | `handler.limit = true` |
| `plugins/internet-kompas.js` | 28 | `handler.limit = true` |
| `plugins/internet-mangga-pop.js` | 78 | `handler.limit = false;` |
| `plugins/internet-misteri.js` | 50 | `handler.limit = false;` |
| `plugins/internet-mltour.js` | 137 | `handler.limit = false; // Tidak ada limit penggunaan` |
| `plugins/internet-pinterest.js` | 99 | `handler.limit = true` |
| `plugins/internet-pinterest2.js` | 141 | `handler.limit = 1` |
| `plugins/internet-pinvideo.js` | 111 | `handler.limit = true` |
| `plugins/internet-pixiv.js` | 50 | `handler.limit = true` |
| `plugins/internet-playstore.js` | 67 | `handler.limit = false` |
| `plugins/internet-roblox.js` | 118 | `handler.limit = false` |
| `plugins/internet-surah.js` | 110 | `handler.limit = false;` |
| `plugins/internet-telegramch.js` | 88 | `handler.limit = true` |
| `plugins/islam-kisahnabi.js` | 25 | `handler.limit = true` |
| `plugins/komiku.js` | 143 | `handler.limit = true` |
| `plugins/ktpmaker.js` | 57 | `handler.limit = true` |
| `plugins/lahelu.js` | 38 | `handler.limit = true` |
| `plugins/lirik.js` | 43 | `handler.limit = false` |
| `plugins/maker-cewekbrat.js` | 23 | `handler.limit = true` |
| `plugins/maker-codesnap.js` | 21 | `handler.limit = true` |
| `plugins/maker-fakediscoard.js` | 74 | `handler.limit = true;` |
| `plugins/maker-fakestory.js` | 42 | `handler.limit = true` |
| `plugins/maker-faketiktok.js` | 53 | `handler.limit = true` |
| `plugins/maker-faketweet.js` | 38 | `handler.limit = true` |
| `plugins/maker-hitamkan.js` | 78 | `handler.limit = true` |
| `plugins/maker-ipqc.js` | 21 | `handler.limit = true` |
| `plugins/maker-mpls.js` | 35 | `handler.limit = true` |
| `plugins/maker-pixelglitch.js` | 31 | `handler.limit = false;` |
| `plugins/maker-sdmtinggi.js` | 41 | `handler.limit = true` |
| `plugins/maker-sertifikatcinta.js` | 64 | `handler.limit = false` |
| `plugins/maker-sertifikatlemot.js` | 60 | `handler.limit = false` |
| `plugins/maker-sertifitolol.js` | 27 | `handler.limit = true` |
| `plugins/maker-textlogo.js` | 54 | `handler.limit = true` |
| `plugins/maker-toblonde.js` | 78 | `handler.limit = true` |
| `plugins/maker-tweet.js` | 57 | `handler.limit = false;` |
| `plugins/maker-ytcomment.js` | 36 | `handler.limit = true` |
| `plugins/nsfw-nhentai.js` | 53 | `handler.limit = false` |
| `plugins/nsfw-rule34.js` | 32 | `handler.limit = false` |
| `plugins/nsfw-wecchi.js` | 32 | `handler.limit = false` |
| `plugins/nsfw-wfauzuri.js` | 32 | `handler.limit = false` |
| `plugins/nsfw-whentai.js` | 28 | `handler.limit = true` |
| `plugins/nsfw-wmaid.js` | 28 | `handler.limit = false` |
| `plugins/nsfw-wmilf.js` | 32 | `handler.limit = false` |
| `plugins/nsfw-wneko.js` | 32 | `handler.limit = true` |
| `plugins/nsfw-woppai.js` | 28 | `handler.limit = true` |
| `plugins/nsfw-woral.js` | 27 | `handler.limit = true` |
| `plugins/nsfw.js` | 70 | `handler.limit = true` |
| `plugins/nsfw2.js` | 28 | `handler.limit = false` |
| `plugins/nsfwstiker.js` | 86 | `handler.limit = true` |
| `plugins/papayang.js` | 20 | `handler.limit = true` |
| `plugins/pindl.js` | 58 | `handler.limit = true;` |
| `plugins/pindl2.js` | 59 | `handler.limit = true;` |
| `plugins/playncs.js` | 195 | `handler.limit = true` |
| `plugins/qbz.js` | 891 | `handler.limit = true` |
| `plugins/qc2.js` | 108 | `handler.limit = true;` |
| `plugins/quotes-bucin.js` | 18 | `handler.limit = true` |
| `plugins/quotes-pantun.js` | 41 | `handler.limit = true` |
| `plugins/quotes-sadboy.js` | 32 | `handler.limit = false` |
| `plugins/random-cecanchina.js` | 16 | `handler.limit = true` |
| `plugins/random-cecanindo.js` | 16 | `handler.limit = true` |
| `plugins/random-cecanjapan.js` | 16 | `handler.limit = true` |
| `plugins/random-cecankorea.js` | 16 | `handler.limit = true` |
| `plugins/random-cecanthailand.js` | 14 | `handler.limit = true` |
| `plugins/random-cecanvietnam.js` | 14 | `handler.limit = true` |
| `plugins/random-papayang.js` | 19 | `handler.limit = true` |
| `plugins/random-ppcp.js` | 25 | `handler.limit = true` |
| `plugins/randomname.js` | 114 | `handler.limit = true` |
| `plugins/renungan.js` | 13 | `handler.limit = true` |
| `plugins/ringtone.js` | 48 | `handler.limit = true` |
| `plugins/roboguru.js` | 41 | `handler.limit = true` |
| `plugins/rpg-cafe.js` | 151 | `handler.limit = true;` |
| `plugins/rpg-ewe.js` | 44 | `handler.limit = false` |
| `plugins/rpg-ewepaksa.js` | 81 | `handler.limit = false` |
| `plugins/rpg-fightnaga.js` | 59 | `handler.limit = true` |
| `plugins/rpg-hitman.js` | 46 | `handler.limit = true` |
| `plugins/rpg-inventory.js` | 60 | `handler.limit = false` |
| `plugins/rpg-jual.js` | 46 | `handler.limit = true` |
| `plugins/rpg-mulai.js` | 23 | `handler.limit = false` |
| `plugins/rpg-pelabuhan.js` | 160 | `handler.limit = true;` |
| `plugins/rpg-phonix.js` | 58 | `handler.limit = true` |
| `plugins/rpg-ramuan.js` | 291 | `handler.limit = true` |
| `plugins/search-applemusic.js` | 42 | `handler.limit = true` |
| `plugins/search-carigrup.js` | 113 | `handler.limit = true` |
| `plugins/search-douyinsearch.js` | 34 | `handler.limit = true` |
| `plugins/search-drama.js` | 155 | `handler.limit = true` |
| `plugins/search-jobstreetsearch.js` | 53 | `handler.limit = true` |
| `plugins/search-kodepos.js` | 128 | `handler.limit = true` |
| `plugins/search-kurogaze.js` | 43 | `handler.limit = true` |
| `plugins/search-resep.js` | 43 | `handler.limit = false;` |
| `plugins/search-soundmeme.js` | 181 | `handler.limit = false` |
| `plugins/search-spotify.js` | 45 | `handler.limit = true` |
| `plugins/search-stickerly.js` | 71 | `handler.limit = true` |
| `plugins/search-tiktok.js` | 66 | `handler.limit = true` |
| `plugins/search-uptodown.js` | 129 | `handler.limit = false;` |
| `plugins/search-webton.js` | 44 | `handler.limit = true` |
| `plugins/search-wiki.js` | 74 | `handler.limit = false;` |
| `plugins/searchcode.js` | 53 | `handler.limit = false` |
| `plugins/sertifikat-darksistem.js` | 29 | `handler.limit = true` |
| `plugins/sound-mangkane1.js` | 21 | `handler.limit = false` |
| `plugins/sound-mangkane2.js` | 20 | `handler.limit = false` |
| `plugins/sound-music.js` | 47 | `handler.limit = false` |
| `plugins/sound-sad.js` | 30 | `handler.limit = true` |
| `plugins/sound.js` | 24 | `handler.limit = false` |
| `plugins/soundmeme.js` | 92 | `handler.limit = true` |
| `plugins/stalk-ig.js` | 46 | `handler.limit = true` |
| `plugins/stalk-ml.js` | 83 | `handler.limit = false;` |
| `plugins/stalk-roblox.js` | 49 | `handler.limit = true` |
| `plugins/stalk-ttstalk.js` | 49 | `handler.limit = true` |
| `plugins/stalk-twitter.js` | 111 | `handler.limit = true;` |
| `plugins/sticker-animebrat.js` | 41 | `handler.limit = true` |
| `plugins/sticker-animebrat2.js` | 37 | `handler.limit = true;` |
| `plugins/sticker-attp.js` | 180 | `handler.limit = false;` |
| `plugins/sticker-audiosticker.js` | 402 | `handler.limit = 1` |
| `plugins/sticker-brat2.js` | 25 | `handler.limit = true` |
| `plugins/sticker-brat3.js` | 108 | `handler.limit = true` |
| `plugins/sticker-bratvid2.js` | 56 | `handler.limit = true` |
| `plugins/sticker-emojimix.js` | 25 | `handler.limit = true` |
| `plugins/sticker-meme.js` | 62 | `handler.limit = true` |
| `plugins/sticker-qc.js` | 67 | `handler.limit = true` |
| `plugins/sticker-ryoyamada.js` | 31 | `handler.limit = false` |
| `plugins/sticker-search.js` | 55 | `handler.limit = true` |
| `plugins/sticker-telegram.js` | 52 | `handler.limit = false;` |
| `plugins/sticker-tenor.js` | 48 | `handler.limit = true` |
| `plugins/sticker-toimg.js` | 61 | `handler.limit = true` |
| `plugins/sticker-tovideo.js` | 29 | `handler.limit = 2` |
| `plugins/stickerly.js` | 151 | `handler.limit = true` |
| `plugins/stikwiki.js` | 41 | `handler.limit = true` |
| `plugins/store-addlist.js` | 128 | `handler.limit = false` |
| `plugins/story-anime.js` | 9 | `handler.limit = true` |
| `plugins/tafsirmimpi.js` | 33 | `handler.limit = true` |
| `plugins/tebak-game.js` | 95 | `handler.limit = false` |
| `plugins/tebakwarna.js` | 104 | `handler.limit = false` |
| `plugins/tohijab.js` | 59 | `handlerHijab.limit = true` |
| `plugins/tool-cekhost.js` | 300 | `handler.limit = false` |
| `plugins/tool-chord.js` | 29 | `handler.limit = true;` |
| `plugins/tool-ip.js` | 18 | `handler.limit = true` |
| `plugins/tool-morse.js` | 63 | `handler.limit = false;` |
| `plugins/tool-spamwa.js` | 32 | `handler.limit = 10` |
| `plugins/tool-uppastebin.js` | 34 | `handler.limit = false` |
| `plugins/tool-ytstalk.js` | 42 | `handler.limit = true` |
| `plugins/tools-ascii.js` | 161 | `handler.limit = true;` |
| `plugins/tools-breach.js` | 87 | `handler.limit = true` |
| `plugins/tools-catbox.js` | 37 | `handler.limit = true` |
| `plugins/tools-cekresi.js` | 180 | `handler.limit = true` |
| `plugins/tools-cekweb.js` | 45 | `handler.limit = false;` |
| `plugins/tools-codepromt.js` | 179 | `handler.limit = true` |
| `plugins/tools-ekspedisilist.js` | 18 | `handler.limit = false` |
| `plugins/tools-encode.js` | 77 | `handler.limit = false` |
| `plugins/tools-hapuswm.js` | 68 | `handler.limit = true` |
| `plugins/tools-hd.js` | 43 | `handler.limit = true` |
| `plugins/tools-hdvid.js` | 89 | `handler.limit = true` |
| `plugins/tools-image.js` | 57 | `handler.limit = true` |
| `plugins/tools-logopronhub.js` | 78 | `handler.limit = false;` |
| `plugins/tools-mikutalk.js` | 27 | `handler.limit = true` |
| `plugins/tools-npmshield.js` | 81 | `handler.limit = true;` |
| `plugins/tools-numbgen.js` | 90 | `handler.limit = false` |
| `plugins/tools-pastebin.js` | 24 | `handler.limit = true` |
| `plugins/tools-proxy.js` | 52 | `handler.limit = true;` |
| `plugins/tools-readqr.js` | 57 | `handler.limit = true;` |
| `plugins/tools-redirect.js` | 31 | `handler.limit = false` |
| `plugins/tools-removebg.js` | 46 | `handler.limit = true` |
| `plugins/tools-removevocal.js` | 104 | `handler.limit = true;` |
| `plugins/tools-rvo.js` | 19 | `handler.limit = true` |
| `plugins/tools-s2c.js` | 76 | `handler.limit = false;` |
| `plugins/tools-sharetext.js` | 28 | `handler.limit = true;` |
| `plugins/tools-tembox.js` | 75 | `handler.limit = true` |
| `plugins/tools-tomp3.js` | 103 | `handler.limit = true` |
| `plugins/tools-unblur.js` | 37 | `handler.limit = true` |
| `plugins/tools-waifutagger.js` | 60 | `handler.limit = true;` |
| `plugins/tools-whatmusic.js` | 63 | `handler.limit = true;` |
| `plugins/tourl.js` | 91 | `handler.limit = false` |
| `plugins/tourl2.js` | 52 | `handler.limit = false;` |
| `plugins/transcibe.js` | 47 | `handler.limit = true;` |
| `plugins/tts-anime.js` | 109 | `handler.limit = true` |
| `plugins/tts-nahida.js` | 16 | `handler.limit = true` |
| `plugins/tts-ondoku.js` | 57 | `handler.limit = true` |
| `plugins/ttsba.js` | 105 | `handler.limit = true` |
| `plugins/tweetmaker.js` | 59 | `handler.limit = false;` |
| `plugins/uhdpaper.js` | 47 | `handler.limit = true` |
| `plugins/wallsearch.js` | 41 | `handler.limit = true` |
| `plugins/whatanime.js` | 125 | `handler.limit = true;` |
| `plugins/yta.js` | 103 | `handler.limit = true` |
| `plugins/ytmp4.js` | 112 | `handler.limit = true` |
| `plugins/ytpost.js` | 36 | `handler.limit = true` |
| `plugins/yts.js` | 46 | `handler.limit = true` |
| `plugins/ytv.js` | 66 | `handler.limit = true` |

## Lampiran D — Ringkasan hasil eksekusi probe

```json
[
  {
    "test": "actual transfer missing receiver",
    "pass": true,
    "balanceBefore": 10,
    "balanceAfter": 7,
    "error": true
  },
  {
    "test": "actual freelimit fresh user",
    "pass": true,
    "granted": 0,
    "cause": "missing freelimit => NaN comparison false"
  },
  {
    "test": "actual claimlimit cooldown formatter",
    "pass": true,
    "typeError": true
  },
  {
    "test": "actual manual reset",
    "pass": true,
    "free": 25,
    "premium": 25,
    "lastResetUnchanged": true
  },
  {
    "test": "actual addlimit string balance",
    "pass": true,
    "result": "105",
    "type": "string"
  },
  {
    "test": "actual concurrent airdrop with mocked sendFile gate",
    "pass": true,
    "admitted": 2,
    "limitCredited": 20
  },
  {
    "test": "actual concurrent world event finish with mocked sendMessage gate",
    "pass": true,
    "finishCalls": 2,
    "bonusCredited": 2
  },
  {
    "test": "actual bard empty input normal return plus handler charge expression",
    "pass": true,
    "charge": 1
  },
  {
    "test": "shop price arithmetic verified against source",
    "pass": true,
    "buyDiamond": 500000,
    "sellDiamond": 2500000,
    "profit": 2000000
  },
  {
    "test": "JSON persistence permanent premium",
    "pass": true,
    "premiumTimeAfterRoundtrip": null
  },
  {
    "test": "model of handler check-await-debit, not full handler runtime",
    "pass": true,
    "admitted": 2,
    "balance": -1
  },
  {
    "test": "actual handler early own-message return",
    "pass": true,
    "limitNaN": true,
    "expNaN": true,
    "jsonLimit": null
  }
]
```
