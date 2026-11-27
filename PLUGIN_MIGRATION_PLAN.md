# PLUGIN MIGRATION PLAN — Tahap 4A: Triase & Klasifikasi 686 Plugin

**Status: laporan saja; belum ada migrasi atau izin mengedit plugin.** Acuan kerja: `DATABASE_STAGE3.md`, audit historis `AUDIT_DATABASE.md`, implementasi aktual `lib/user-service.js`, serta source dispatcher/loader. Nomor baris di bawah adalah baris sumber 1-based pada snapshot kerja ini, bukan asumsi bahwa working tree bersih.

## 1. Snapshot, cakupan, dan hasil hitung

- HEAD saat mulai: `59a5f3e0bac12ec5bb50ba3735630f4ff15b1ad1`. Tujuh file tracked sudah modified, termasuk dua plugin (`sticker-audiosticker.js`, `sticker-sticker.js`); `AUDIT_DATABASE.md` dan `test-sticker.mjs` sudah untracked. Semua perubahan awal dipertahankan.
- Ditemukan **686 file**, semuanya `.js`, seluruhnya pada tingkat atas `plugins/`; tidak ada `plugins/index`. Loader memilih folder dan import dinamis pada `main.js:235–250`; hitungan source bukan jumlah plugin berhasil dimuat.
- Semua source dibaca secara terprogram tanpa import/eksekusi plugin. Acorn modern bawaan Node **8.19.0**, `ecmaVersion:latest`, `sourceType:module`: **684 parse berhasil, 2 gagal**. Dua sumber gagal dibaca utuh; `node --check` mengonfirmasi error yang sudah ada.

| Klasifikasi utama (unik per file) | Jumlah | Arti |
|---|---:|---|
| A — metadata saja, dikelola dispatcher | 314 | Tidak perlu edit untuk migrasi limit/identitas; rincian A1/A0/AP/A-Q di bawah. |
| B — kandidat migrasi standar | 115 | Baca/identitas atau mutasi user/reward biasa; kandidat, bukan otomatis aman diedit massal. |
| C — kasus khusus/sensitif | 43 | Owner/admin, entitlement/recovery, reset/delete/transfer/exchange, settlement multipengguna/event, ekspor atau bypass dinamis. |
| Di luar sasaran migrasi helper ini | 214 | Tidak menyentuh kontrak yang diminta, atau hanya kecocokan kata/DB lain; tetap tercatat dalam manifest. |
| **Total dipindai** | **686** | Tepat satu klasifikasi utama untuk setiap path. |

Rincian A: **A1 214**; **A0 74**; **AP 25**; **A-Q 1**. **A1** mengikuti definisi ketat permintaan: biaya true/angka positif tanpa akses user/mutasi manual. **A0** metadata gratis/nonpremium (`limit=false` dan/atau `premium=false`, tanpa biaya positif), termasuk lima file yang hanya mendeklarasikan premium=false; **AP** metadata premium-only, dapat disertai limit=false; keduanya dicatat sebagai pendamping metadata, bukan command berbayar. **A-Q** adalah `ai-hutao.js`: metadata biaya saja pada sumber tetapi modul gagal syntax check, sehingga karantina loadability tetap berlaku. Aman untuk *tidak dimigrasikan* bukan berarti teruji runtime.

Rekonsiliasi metadata: **307 file/deklarasi limit = 223 true/angka positif + 84 false**; **48 deklarasi premium**. Hitungan metadata boleh beririsan dengan B/C dan tidak dijumlahkan sebagai kategori tambahan. Delapan file metadata biaya nonnol juga menyentuh users sehingga masuk B, bukan A: `rpg-cafe.js`, `rpg-fightnaga.js`, `rpg-hitman.js`, `rpg-jual.js`, `rpg-pelabuhan.js`, `rpg-phonix.js`, `rpg-ramuan.js`, `sticker-audiosticker.js`. Ini tidak membuktikan debit limit ganda: reward/biaya RPG non-limit berbeda dari biaya command.

## 2. Kontrak helper aktual yang membatasi migrasi

| API/aturan | Kontrak yang dipakai | Bukti |
|---|---|---|
| `getUser(jid)` | Async; additive full defaults, default limit20/level1; dapat menginisialisasi/memersist akun. Mengembalikan `structuredClone`, bukan referensi mutable dan bukan objek frozen. Menulis clone tidak mengubah DB. Jangan gunakan untuk existence check yang tidak boleh membuat akun. | `lib/user-service.js:107–123,259–266` |
| `authorizeAndUseLimit(jid, amount=0, {requirePremium=false})` | Amount Number safe integer nonnegatif; entitlement diambil pada waktu transaksi dan debit satu commit. Return `{ok,reason,used,remaining,unlimited}`; insufficiency/izin ditolak lewat ok:false; write failure reject. Owner/premium unlimited mempunyai used0. | `lib/user-service.js:170–176,192–199,275–293` |
| `addLimit(jid, amount)` | Kredit positif Number safe integer, cek overflow, return saldo baru. Bisa init user; tidak memeriksa cooldown, reward ID, pengurangan money/EXP, atau replay. Bukan setter saldo absolut atau API transfer. | `lib/user-service.js:164–168,303–312` |
| `refundLimit(jid, amount)` | Kredit positif hanya akun yang masih ada/valid, checked di antrean; akun hilang/invalid return null tanpa write/rekreasi. Return saldo baru jika berhasil, failure reject. Bukan token reservation/idempotency API. | `lib/user-service.js:315–328` |
| Identitas DB vs transport | Sender DB pada `m.userJid` dan command-context `userJid`; transport `m.sender`, mention/caption/participant JID tetap asli. Hook all/before belum menerima `extra.userJid` secara universal, maka gunakan `m.userJid`; target mention/lawan perlu resolusi terverifikasi sendiri. Dilarang menebak PN dari digit/suffix LID atau merge akun historis. | `handler.js:109–119,191–200,231–237,263–279,358–379`; `DATABASE_STAGE3.md:9,66` |
| Billing metadata | true=1; false/absent/0 gratis; angka safe integer nonnegatif. Izin/level terlebih dahulu, debit sebelum plugin; tidak ada debit finally kedua. Biaya throw di-refund, normal return (termasuk error ditangkap/no-op) tetap billable. Jangan menambah authorize/refund kedua untuk biaya metadata sama. | `handler.js:352–410,430–451`; `DATABASE_STAGE3.md:11–12,26` |
| Delta rollback | Commit menyimpan `before` dari descriptor dan `applied`; saat write gagal dan saldo legacy berubah, undo delta menggunakan `current + (before - applied)`, dengan safe-integer guards. Bukan restore snapshot lama dan bukan `before-current`. Tidak memberi rollback otomatis untuk mutasi plugin multi-field/lintas akun. | `lib/user-service.js:126–155`; `DATABASE_STAGE3.md:15,54,69` |
| Reset/lifecycle/write queue | Reset harian set50, skip owner/premium aktif/permanen, root lastReset id-ID Asia/Jakarta. Due reset eksklusif di luar lease pesan; dalam lease ditolak RESET_DURING_ACTIVITY. withDatabaseActivity bukan lock transaksi untuk direct writer; flushDatabase satu antrean commit. | `lib/user-service.js:245–257,338–380`; `DATABASE_STAGE3.md:16–19,24,64–69` |

**API yang belum ada:** setter/patch user generik, atomic claim cooldown+multi-reward, adjustment/set saldo absolut, exchange money+limit, transfer lintas akun, delete user, grant/extend/revoke premium, list snapshot seluruh pengguna, dan manual-reset route di luar lease. Nama usulan pada `AUDIT_DATABASE.md:251–267` adalah desain historis, bukan export yang boleh langsung diimport. `checkAndUseLimit` hanyalah wrapper kompatibilitas positif. Bukan solusi menulis `const user=await getUser(...); user.limit+=n`, memanggil refund untuk reward, atau merangkai debit/kredit dua transaksi terpisah lalu mengklaim atomic.

## 3. Metode pemindaian dan batas bukti

1. Baseline SHA-256 854 file nonvolatile direkam di scratch di luar repo; `plugins/` seluruhnya dan `database.json` termasuk. Dependency/session/tmp/.git dikecualikan; session dan isi record pribadi tidak disalin.
2. Traversal rekursif semua 686 path + byte read; AST memisahkan assignment metadata, akses users, alias, destructuring, assignment berantai, update, delete, mutator koleksi, computed key, callback `Object.entries`/`Object.values`, serta hook di luar fungsi command. Scan literal terpisah memeriksa users/limit/premium/reset/userData/userJid, database.json, ekspor dan eksekusi dinamis.
3. Source review menutup alias dinamis yang penting: `u.limit`, `user[reward]`, `senderData[item]`, `receiverData[item]`, `list.map(([user,data])=>data.limit=lim)`, destructuring profile, salinan leaderboard, dan `hilman`/`handlerHijab`/`Fruatre` sebagai fungsi metadata nonstandar. Baca dan tulis dibedakan; regex `.limit` saja tidak cukup.
4. Graph Tier2 diindeks full sebagai `home-rega-Projects-Bot`, generasi `2026-11-27T04:42:48Z`, persistence=false. search_graph → trace_path both → get_code_snippet memeriksa admission/commit; check_index_coverage memeriksa core paths serta seluruh scope plugins tanpa pagination tersisa. Gap `AUDIT_DATABASE.md:338` dan `ai-hutao.js:1–5,73–130` ditutup baca sumber langsung. Edge dinamis/generic graph tidak dianggap bukti caller tepat; seluruh klasifikasi ditambatkan pada sumber.
5. Analisis AST alias adalah konservatif berbasis file, bukan pembuktian runtime/dataflow sempurna. Tidak ada import plugin, startup bot, koneksi WhatsApp, eksekusi owner/reset, instalasi dependency, npm test, atau tes yang dapat menulis DB. Klaim race di sini adalah peninjauan statis/rujukan audit historis, bukan reproduksi baru.

## 4. Kategori C — tinjau sebelum batch standar

| File | Subtipe | Baris dan pola/keputusan khusus |
|---|---|---|
| `plugins/_antierror.js` | RECOVERY | L11,31–34: clamp limit menjadi 0 atau 999999999999999999; recovery wajib mendahului admission. Nilai batas lama bukan safe integer. Jangan mengganti clamp dengan addLimit atau getUser().limit = …; kebijakan sanitizer perlu persetujuan. |
| `plugins/_antitoxic.js` | MODERATION-HOOK | L6,11–15: warning+=1, banned=false dan warning=0 dari before-hook; ini perubahan status akses akun, bukan reward biasa. Pertahankan makna warning versus warn; keputusan false pada banned perlu review, bukan dibetulkan diam-diam. |
| `plugins/_premium.js` | ENTITLEMENT | L4,9–12: role, premiumTime=0 dan premium=false dari before-hook. Penyamaan aturan expiry/permanen memerlukan setter premium transaksional, bukan mutasi snapshot. |
| `plugins/backup.js` | EXPORT-SCHEDULER | L5–15: cron membaca file ./database.json dan mengekspor snapshot; bukan mutasi saldo. Import punya side effect scheduler, sehingga tidak diimport saat audit; flush/konsistensi snapshot/reload/otorisasi dan dependency perlu review terpisah. |
| `plugins/game-tictactoe-ans.js` | WINNER-SETTLEMENT | L14–22,28–34,60–65: user.money=(user.money&#124;&#124;0)+REWARD_* bagi winner dari state game, bukan selalu sender. endGame/hapus room dan pembayaran perlu finalisasi konsisten dengan commit gagal. State transport playerX/playerO tidak boleh ditimpa dengan DB JID. |
| `plugins/game-war-attack.js` | MULTIUSER | L42,49,75,82,250,257,308,315: money +=/-= pada pemain state war. Settlement/finalisasi bersama perlu anti-duplikasi. |
| `plugins/game-war.js` | MULTIUSER-READ | L42–48,76–80,92–96: baca syarat money/level dan simpan identitas peserta ke state war; pasangan game-war-attack. Tidak menulis saldo langsung di file ini. |
| `plugins/games-_tictactoe.js` | MULTIUSER | L72,83–86: users[playerX/playerO/winner].exp += …; pembayaran beberapa peserta dari hook perlu finalisasi sekali dan identitas tiap peserta. |
| `plugins/owner-addlimit.js` | OWNER-LIMIT | L4–20: users[who]={limit:0}, users[who].limit += jumlah. ParseInt/default 1000, input bertanda dan target PN/LID perlu ditinjau; addLimit hanya jumlah positif safe integer, default akun baru helper=20. |
| `plugins/owner-addowner.js` | ENTITLEMENT-POLICY | L8,12: global.owner.push(...) menambahkan nomor owner sementara; sumber owner dibaca getOwnerJids/entitlement (lib/user-service.js:179–199), sehingga memengaruhi unlimited/reset walau tanpa akses users literal. Ini policy/otorisasi, bukan operasi addLimit. |
| `plugins/owner-addprem.js` | OWNER-PREMIUM | L18–30,38–39,55–61,77–78: konstruktor minimal, premium=true/false, premiumTime=Infinity/now+ms/+=ms/0. Field register berbeda dari registered. Setter/extend/revoke premium belum tersedia. |
| `plugins/owner-banuser.js` | ADMIN-USER | L8–12: users[who].banned=true dan banReason; otorisasi/target akun sensitif, setter belum ada. |
| `plugins/owner-cheat.js` | OWNER-SET | L4–20 terutama L5: limit=9999 dan overwrite money/level/EXP/inventaris. Set absolut bukan kredit addLimit; perlu adjustment tervalidasi dan kontrak field. |
| `plugins/owner-deluser.js` | DELETE | L28: delete global.db.data.users[user]. Jangan membuat ulang user melalui getUser saat refund/cleanup; API delete belum ada. |
| `plugins/owner-exec.js` | DYNAMIC-BYPASS | L8,17–19: shell owner arbitrer dapat mengubah berkas/database di luar helper. Tidak ada mutasi saldo bernama yang bisa dipetakan statis; batas trust, bukan kandidat codemod. |
| `plugins/owner-exec2.js` | DYNAMIC-BYPASS | L36–39,62–63: new Function mengeksekusi input owner dan dapat mengakses global db. Tidak ada jaminan single-writer dari migrasi statis. |
| `plugins/owner-getdb.js` | EXPORT | L4–5: baca ./database.json dan kirim seluruh database; bukan penulis saldo. Review flush snapshot/privasi, tidak otomatis aman hanya karena read-only. |
| `plugins/owner-listown.js` | BULK-READ | L16–22,35: iterasi seluruh user, baca owner/ownerTime/name. Tidak menulis saldo; review akses massal/identitas dan privasi. Tidak cukup memanggil getUser hanya untuk sender. |
| `plugins/owner-listprem.js` | BULK-READ | L2–5,18–24,28,33: filter semua premiumTime dan daftar expiry. Tidak menulis saldo; samakan predicate entitlement, jangan mengklaim premiumTime>=1 berarti masih aktif. |
| `plugins/owner-rm.js` | FILE-BYPASS | L34–35: join(__dirname, ../ + text) lalu unlinkSync(file), path pilihan owner dapat menghapus file kode/database. Batas trust di luar helper; tidak dieksekusi pada audit. |
| `plugins/owner-sf.js` | FILE-BYPASS | L26–27,46,54–56: writeFile(pathFile/text, quotedCode/media) dapat mengganti kode/plugin atau path input owner, termasuk database bila diarahkan ke sana. Batas operator filesystem; tidak ada mutasi saldo statis yang dapat dicodemod. |
| `plugins/owner-unbanuser.js` | ADMIN-USER | L12–15: banned=false dan banReason kosong; satu unit perubahan akun, bukan saldo. |
| `plugins/resetlimit.js` | RESET-MASSAL | L2–5: Object.entries(users) → list.map(([user,data]) => data.limit=lim); default 25, seluruh user, tanpa lastReset. resetLimits() helper memakai 50/skip entitlement/marker harian dan due reset dilarang di lease aktif. Butuh routing eksklusif di luar lease + keputusan policy, bukan replace satu baris. |
| `plugins/rpg-addexp.js` | OWNER-REWARD | L8,13–17: user.exp=0/+=jumlah pada target owner. Bukan addLimit; API patch EXP tervalidasi belum ada. |
| `plugins/rpg-addmoney.js` | OWNER-REWARD | L8,13–17: user.money=0/+=jumlah pada target owner. Bukan addLimit; API patch money tervalidasi belum ada. |
| `plugins/rpg-berdagang.js` | MULTIUSER | L8–10,23–25,35–36: user/target.money -=amount lalu +=profit. L50–51 menjadwalkan sendResult dengan detached setTimeout berkali-kali; callback melewati lease pesan. Validasi, cooldown, jadwal dan settlement dua akun perlu rancangan lifecycle/commit tersendiri. |
| `plugins/rpg-berkebun.js` | CROSS-NAMESPACE | L4,40–46: user[key]+=hasilPanen[key], user[`bibit${key}`]-=100, db.data.bots.stock[`bibit${key}`]+=100, lastberkebon=timestamp. Perubahan shared stock dan user harus bersama; ejaan lastberkebon dipertahankan. |
| `plugins/rpg-buy.js` | EXCHANGE-LIMIT | L10,41,76,119–131: user[paymentMethod]-=harga*total; user[item]+=total; sell kebalikannya. Item mencakup limit; paymentMethot salah eja memang ada pada sumber, jangan dinormalisasi di laporan. Perlu exchange atomic money+limit, bukan debit metadata atau dua helper terpisah. Harga tidak diubah pada 4A. |
| `plugins/rpg-craft.js` | CROSS-NAMESPACE | L4,7–17,73–117: user resource -= n disertai stock.resource += n pada L73–76,84–85,93–95,103–105,113–114; stock adalah db.data.bots.stock. Item/equipment/money dan shared stock harus satu unit transaksi, bukan helper user saja. |
| `plugins/rpg-duel.js` | MULTIUSER | L12,25–30,52–70: inisialisasi lawan minimal, penanda lastduel dan pembayaran user/enemy; jangan migrasi salah satu sisi saja. |
| `plugins/rpg-dungeon.js` | MULTIUSER | L87,109–131: loop users[p] mengubah health/equipment/money/EXP/reward/cooldown banyak peserta; transaksi kelompok, bukan hanya userJid sender. |
| `plugins/rpg-event.js` | EVENT-LIMIT | L62–80,108–141 khusus L124: bonus limit +1 plus money/EXP per peserta. Reward mendahului await kirim hasil, hapus event sesudahnya; butuh finalisasi event sekali, bukan addLimit saja. Risiko sumber statis selaras audit historis; tidak direproduksi ulang di 4A. |
| `plugins/rpg-koboy.js` | RECORD-LIFECYCLE | L8,33,48–49: referensi user diambil sebelum await reply lalu db.data.users[m.sender]=user dapat memasang ulang akun yang terhapus selama await. L54,81–83: money/EXP reward dan hapus state game. Ini risiko sumber statis, belum diuji ulang; jangan menulis snapshot lama kembali. |
| `plugins/rpg-membunuh.js` | MULTIUSER | L11–24,31–39: init dua akun, health/money korban berkurang dan money sender bertambah. Perlu transaksi lintas akun. |
| `plugins/rpg-merampok.js` | MULTIUSER | L10–25,30–36: init dua akun, debit korban/kredit sender dan cooldown. Perlu transaksi lintas akun. |
| `plugins/rpg-minecraftbattle.js` | ROOT-INIT | L9–21: global.db.data=...&#124;&#124;{}, data.users=...&#124;&#124;{}, constructor record {}, root monsters/items. L24–28,48,59–60: init dan reward user. Root fallback di plugin harus ditinjau bersama fail-closed DATABASE_NOT_READY helper; jangan mengganti namespace/root dengan snapshot minimal. |
| `plugins/rpg-penjara.js` | ADMIN-USER | L3–14,28–29,47,50: admin/owner menetapkan target.jailUntil=Date.now()+time; status/kabur juga menulis user.jailUntil. Resolusi target dan setter moderasi perlu review; bukan sekadar baca status. |
| `plugins/rpg-resetbansos.js` | ADMIN-RESET | L2,7,11: owner menulis user.lastBansos=0 pada target. Bukan reset limit; kapitalisasi lastBansos berbeda dari lastbansos pada command bansos. Jangan rename otomatis. |
| `plugins/rpg-sawer.js` | TRANSFER-MONEY | L10–17: user.money-=count; aa.money+=count. Dua akun/satu commit; API belum tersedia. |
| `plugins/rpg-shop.js` | EXCHANGE-LIMIT | L4–5,93–94,186,229–241: computed buy/sell money+limit, paymentMethot dipertahankan literal. Command berbagi buy/sell dengan rpg-buy; dispatcher berhenti setelah satu plugin, bukan bukti keduanya menagih sekaligus. |
| `plugins/rpg-simulator.js` | CROSS-NAMESPACE | L9–11,165–207: aset_mu pada data[id] +=1 di L166,176,186,196,206 disertai _db[id].money-=harga pada L167,177,187,197,207; data=simulator dan _db=users. L227–260 juga mengubah data pasangan; jangan migrasi debit money terpisah dari state namespace simulator. |
| `plugins/rpg-transfer.js` | TRANSFER-LIMIT | L5,56–66: senderData[item]-=amount; receiverData[item]=0/+=amount; item dapat limit. Kedua identitas/akun harus valid sebelum debit. Helper belum punya transfer atomic; pasangan authorizeAndUseLimit+addLimit bukan pengganti (premium bisa bebas debit dan dua commit dapat parsial). |
| `plugins/set-redeem.js` | OWNER-REDEEM-CONFIG | L3,16–24,34: db.data.redeem={code,limit,exp,money,expired}; ini konfigurasi root hadiah, BUKAN saldo users[jid].limit. Validasi angka/expiry dan konsistensi dengan claimredeem perlu review; helper setter belum ada. |

## 5. Kategori B — kandidat standar, bukan izin codemod massal

Semua akses user masuk daftar, termasuk reward non-limit, registrasi, AFK, age, dan pembaca UI; moderasi akun serta perubahan lintas namespace dinaikkan ke C. Ini sengaja lebih luas dari daftar 27 plugin saldo pada audit historis. **B-WRITE** perlu transaksi/sanitizer sesuai field; **B-READ** tidak mempunyai mutasi user AST, tetapi masih memerlukan perbaikan identitas/predicate/snapshot. exp-ceksn adalah pendamping identitas/SN tanpa akses DB langsung. Fungsi all/before/after dan callback tetap dihitung meski bukan body command. B tidak berarti aman diubah otomatis; konversi ekonomi satu user pun tetap butuh atomic multi-field.

| File | Jenis | Baris akses terkait | Pola/perhatian migrasi |
|---|---|---|---|
| `plugins/@verify.js` | B-WRITE | 3, 5 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.registered = …</code> |
| `plugins/_alert.js` | B-WRITE | 10–11, 15, 22 | L10–15 membuat record {} untuk raw sender; ganti jalur init/identitas tanpa kehilangan lastNotified/banReason. Contoh mutasi: <code>global.db.data.users[m.sender] = …</code> |
| `plugins/_claim-limit.js` | B-WRITE | 6, 8, 17, 21 | L2,6–21: rewards.limit=10, user[reward]+=rewards[reward] dan lastclaim; computed key betul-betul dapat limit. Cooldown+reward+role cap perlu satu unit; disable bukan disabled. Contoh mutasi: <code>user[reward] += …</code> |
| `plugins/_role.js` | B-WRITE | 6, 133 | L6,133: overwrite role RPG; bukan setter premium. Jangan menjadikan role sebagai sumber entitlement. Contoh mutasi: <code>user.role = …</code> |
| `plugins/afk-_afk.js` | B-WRITE | 3, 9–10, 14 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.afk = …</code> |
| `plugins/afk-afk.js` | B-WRITE | 2–4 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.afk = …</code> |
| `plugins/cek-warn.js` | B-READ | 5 | Pembacaan record/identitas user; arahkan ke snapshot helper dan periksa target PN/LID. Tidak ada mutasi user terdeteksi pada AST file ini. |
| `plugins/claimredeem.js` | B-WRITE | 2, 28–30, 32, 36 | L2–4,25–32: user.limit=(user.limit&#124;&#124;0)+activeRedeem.limit; EXP/money dan lastredeem terkait. Root redeem adalah konfigurasi, bukan saldo. Claim atomic/idempotency belum tersedia. Contoh mutasi: <code>user.limit = …</code> |
| `plugins/enable.js` | B-WRITE | 4, 96 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.autolevelup = …</code> |
| `plugins/exp-ceksn.js` | B-READ | 5 | L5: createHash(md5).update(m.sender) menghitung SN dari identitas transport, sedangkan main-daftar L34 dan exp-unreg L18 memakai JID_USER hasil resolusi lokal. Tidak membaca/menulis DB; B-READ identitas pendamping agar batch registrasi/SN konsisten memakai userJid tanpa mengubah transport. |
| `plugins/exp-unreg.js` | B-WRITE | 15, 24 | L7–18: lookup JID lokal/SN lalu L24 hanya user.registered=false; TIDAK menghapus akun meskipun teks balasan menyatakan dihapus. Pasangkan migrasi identitas dengan main-daftar dan exp-ceksn; setter registrasi belum ada. Contoh mutasi: <code>user.registered = …</code> |
| `plugins/fun-angka.js` | B-WRITE | 19 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>global.db.data.users[m.sender].exp += …</code> |
| `plugins/game-asahotak-ans.js` | B-WRITE | 20 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>global.db.data.users[m.sender].exp += …</code> |
| `plugins/game-blackjack.js` | B-WRITE | 284 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>global.db.data.users[conn.blackjack[m.chat].idPemain].exp += …</code> |
| `plugins/game-bom-ans.js` | B-WRITE | 13, 39, 60, 82 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>users.exp = …</code> |
| `plugins/game-caklontong_ans.js` | B-WRITE | 13 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>global.db.data.users[m.sender].exp += …</code> |
| `plugins/game-family100_ans.js` | B-WRITE | 20, 22 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>users.exp += …</code> |
| `plugins/game-lengkapikalimat-ans.js` | B-WRITE | 20 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>global.db.data.users[m.sender].exp += …</code> |
| `plugins/game-susunkata_ans.js` | B-WRITE | 12–13 | L12–13: before-hook money += hadiah, limit +=1. Pakai m.userJid untuk DB; state game/winner tidak boleh memberi reward ulang ketika persist gagal. Contoh mutasi: <code>global.db.data.users[m.sender].money += …</code> |
| `plugins/game-tebakan-ans.js` | B-WRITE | 20 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>global.db.data.users[m.sender].exp += …</code> |
| `plugins/game-tebakanime_ans.js` | B-WRITE | 23 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>global.db.data.users[m.sender].exp += …</code> |
| `plugins/game-tebakgambar-ans.js` | B-WRITE | 20 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>global.db.data.users[m.sender].exp += …</code> |
| `plugins/game-tebaklirik_ans.js` | B-WRITE | 19 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>global.db.data.users[m.sender].exp += …</code> |
| `plugins/game-tebakmakanan-ans.js` | B-WRITE | 40 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>global.db.data.users[m.sender].exp += …</code> |
| `plugins/game-tebaktebakan_ans.js` | B-WRITE | 20 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>global.db.data.users[m.sender].exp += …</code> |
| `plugins/game-togel.js` | B-WRITE | 14, 19–20, 25, 28, 48, 61, 64–65, 67, 75 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>global.db.data.users[m.sender].koin -= …</code> |
| `plugins/group-sider.js` | B-READ | 21–22, 26–27, 35 | Pembacaan record/identitas user; arahkan ke snapshot helper dan periksa target PN/LID. Tidak ada mutasi user terdeteksi pada AST file ini. |
| `plugins/group-tutupjam-bukajam.js` | B-WRITE | 45 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>db.data.users[m.sender].exp += …</code> |
| `plugins/hilman.js` | B-WRITE | 10, 15–16 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.ownerWelcome = …</code> |
| `plugins/info-toplimit.js` | B-READ | 2–4, 12, 21 | L2–4,10–12: agregasi read-only seluruh saldo; metadata limit=false tidak menjadikannya A karena tetap membaca users. API list/snapshot semua user belum ada. |
| `plugins/levelup.js` | B-WRITE | 14, 24, 27, 40–41 | L14,24–41: level++/role dan bonus limit+money pada milestone; marker level dan reward harus konsisten. Contoh mutasi: <code>user.level ++</code> |
| `plugins/main-daftar.js` | B-WRITE | 27, 29–30, 52–55 | L13–30,52–55: resolusi JID lokal serta init limit10/level0/premiumTime0; konsolidasikan pada identitas handler/getUser tanpa menimpa ekstensi. Setter registrasi belum ada. Contoh mutasi: <code>global.db.data.users[JID_USER] = …</code> |
| `plugins/main-limit.js` | B-READ | 10, 20, 24 | L10,20,24–37: read-only saldo/expiry dan denominator UI1000; getUser/getEntitlement dapat menyamakan baca, perubahan denominator perlu kebijakan. |
| `plugins/menu.js` | B-READ | 29, 34, 50–51, 76–77, 218–219 | L29,34: read-only saldo/expiry. L50–51,76–77,218–219 adalah metadata menu, bukan debit. premiumTime>=1 tidak sepadan dengan entitlement aktif. |
| `plugins/nsfw-nhentaidl.js` | B-READ | 13, 34 | L13: baca age dari raw sender; premium=true metadata L34. Tidak menulis limit, tetapi identitas/snapshot baca perlu migrasi. |
| `plugins/nsfw2.js` | B-READ | 10, 27–28 | L10: baca age dari raw sender; metadata premium=true/limit=false L27–28. B-read, bukan A murni. |
| `plugins/owner-join.js` | B-READ | 25, 27, 47 | Pembacaan record/identitas user; arahkan ke snapshot helper dan periksa target PN/LID. Tidak ada mutasi user terdeteksi pada AST file ini. |
| `plugins/rpg-adventure.js` | B-WRITE | 3, 6–12, 48–59 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>global.db.data.users[m.sender].health -= …</code> |
| `plugins/rpg-airdrop.js` | B-WRITE | 6, 21–23, 30–33, 36, 38 | L6–8,20–38 khusus L31: u.limit += parseInt(rewards.limit). Await sendFile sebelum reward/lastclaim memungkinkan klaim bertumpuk; mengganti += dengan await addLimit saja belum menutup race. Contoh mutasi: <code>u.sampah += …</code> |
| `plugins/rpg-akuntt.js` | B-READ | 3 | Pembacaan record/identitas user; arahkan ke snapshot helper dan periksa target PN/LID. Tidak ada mutasi user terdeteksi pada AST file ini. |
| `plugins/rpg-akunyt.js` | B-READ | 2, 4 | Pembacaan record/identitas user; arahkan ke snapshot helper dan periksa target PN/LID. Tidak ada mutasi user terdeteksi pada AST file ini. |
| `plugins/rpg-atm.js` | B-WRITE | 3, 12–13 | L3,9–13: guard kapasitas lalu user.money-=xpperlimit*count dan user.bank+=count; perlu satu transaksi multi-field, bukan addLimit. Contoh mutasi: <code>user.money -= …</code> |
| `plugins/rpg-bank-nabung.js` | B-WRITE | 3, 5, 10–12 | L3,8–12: guard money lalu money-=xpperlimit*count, bank+=count; validasi safe integer dan kedua field satu commit. Contoh mutasi: <code>global.db.data.users[m.sender].money -= …</code> |
| `plugins/rpg-bank.js` | B-WRITE | 6, 15, 19–24 | L5–6: who dapat target lain; L19–24 mengisi atm/bank/fullatm/money/chip/robo pada record target. Ini writer meskipun tampilan menyerupai read-only. Jangan mengganti default lewat clone tanpa setter dan review nilai lama. Contoh mutasi: <code>user.atm = …</code> |
| `plugins/rpg-bankcek.js` | B-READ | 10, 17 | Pembacaan record/identitas user; arahkan ke snapshot helper dan periksa target PN/LID. Tidak ada mutasi user terdeteksi pada AST file ini. |
| `plugins/rpg-banktarik.js` | B-WRITE | 3, 10–11 | L3,9–11: guard bank lalu bank-=xpperlimit*count, money+=count; validasi safe integer dan kedua field satu commit. Contoh mutasi: <code>user.bank -= …</code> |
| `plugins/rpg-bansos.js` | B-WRITE | 2, 12–13, 15, 17, 20 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.money -= …</code> |
| `plugins/rpg-berburu.js` | B-WRITE | 2, 7–18, 38–41 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.banteng = …</code> |
| `plugins/rpg-bossbattle.js` | B-WRITE | 10–11, 13–16, 33, 40–41 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>global.db.data.users[m.sender] = …</code> |
| `plugins/rpg-bounty.js` | B-WRITE | 3, 6–8, 52–53, 72, 79–80, 87–89 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.bounty = …</code> |
| `plugins/rpg-buah.js` | B-READ | 2 | Pembacaan record/identitas user; arahkan ke snapshot helper dan periksa target PN/LID. Tidak ada mutasi user terdeteksi pada AST file ini. |
| `plugins/rpg-cafe.js` | B-WRITE | 2–3, 6, 58–61, 70–76, 88–89, 102, 130, 151 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.money = …</code> |
| `plugins/rpg-casino.js` | B-WRITE | 13, 16–17, 22, 25 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>global.db.data.users[m.sender].exp -= …</code> |
| `plugins/rpg-ceklevel.js` | B-READ | 4 | Pembacaan record/identitas user; arahkan ke snapshot helper dan periksa target PN/LID. Tidak ada mutasi user terdeteksi pada AST file ini. |
| `plugins/rpg-claim.js` | B-WRITE | 4, 15–18, 25–29 | L4,15–29: init limit0 jika falsy, +=5 dan lastclaim. Jangan mengubah cooldown/hadiah/default tanpa persetujuan; helper addLimit bukan atomic multi-field claim. Contoh mutasi: <code>user.money = …</code> |
| `plugins/rpg-collect.js` | B-WRITE | 3, 6–7, 9–11 | L3–11: money/potion dan lastclaim bersama, tidak mengkredit limit langsung. Contoh mutasi: <code>user.money += …</code> |
| `plugins/rpg-createakunyt.js` | B-WRITE | 2, 14 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.youtube_account = …</code> |
| `plugins/rpg-creatett.js` | B-WRITE | 3, 13 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.tiktok = …</code> |
| `plugins/rpg-ewe.js` | B-WRITE | 2–5, 43–44 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>global.db.data.users[m.sender].money = …</code> |
| `plugins/rpg-ewepaksa.js` | B-WRITE | 4, 6, 9, 49–51, 70, 81–82 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.money += …</code> |
| `plugins/rpg-fightnaga.js` | B-WRITE | 3, 12, 18, 29–30, 42–44, 47–49, 59 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>global.db.data.users[m.sender].money += …</code> |
| `plugins/rpg-freelimit.js` | B-WRITE | 2, 7, 9–10 | L2–10: syarat limit kosong, +=5 dan freelimit timestamp. Field freelimit belum punya default helper; guard+cooldown+kredit harus atomic. Contoh mutasi: <code>user.limit += …</code> |
| `plugins/rpg-gajian.js` | B-WRITE | 2, 7–9, 11 | L2–11: money/EXP dan lastclaim bersama, tidak mengkredit limit langsung. Contoh mutasi: <code>global.db.data.users[m.sender].money += …</code> |
| `plugins/rpg-grab.js` | B-WRITE | 5, 98–107, 132 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.diamond += …</code> |
| `plugins/rpg-heal.js` | B-WRITE | 2, 4–6, 29–31 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.health = …</code> |
| `plugins/rpg-hero.js` | B-WRITE | 2, 8, 78–82 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.exp += …</code> |
| `plugins/rpg-hitman.js` | B-WRITE | 2, 4–8, 29–33, 46 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.lastmisi = …</code> |
| `plugins/rpg-hunt.js` | B-WRITE | 44, 56, 63–64, 69, 72, 77–78 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>player.healt -= …</code> |
| `plugins/rpg-huntzone.js` | B-WRITE | 5–6, 8, 16, 98–99 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>global.db.data.users[m.sender] = …</code> |
| `plugins/rpg-inventory.js` | B-READ | 2, 28, 60 | L2,28: read-only inventory/limit; metadata false. Jangan menghapus field RPG. |
| `plugins/rpg-jual.js` | B-WRITE | 2, 30, 35–36, 46 | L2,30–36,46: user[item]-=jumlah dan money+=total, ditambah metadata command limit=true yang terpisah. B ekonomi satu user; key item harus dibatasi ke daftar sumber dan kedua field satu transaksi. Contoh mutasi: <code>user[item] -= …</code> |
| `plugins/rpg-kandang.js` | B-WRITE | 2, 12–14 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user[v] = …</code> |
| `plugins/rpg-karung.js` | B-WRITE | 2, 5–9, 18 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.botol = …</code> |
| `plugins/rpg-kerja.js` | B-WRITE | 2, 5, 50–51 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.lastKerjaRPG = …</code> |
| `plugins/rpg-koin.js` | B-WRITE | 15, 33–35, 47–49 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>player.money = …</code> |
| `plugins/rpg-leaderboard.js` | B-READ | 28 | L19,28–44: salinan via {...data,jid} dan computed v[type], termasuk limit; read-only agregat, bukan mutasi saldo asli. |
| `plugins/rpg-livett.js` | B-WRITE | 3, 20–23 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.tiktok.views += …</code> |
| `plugins/rpg-maling.js` | B-WRITE | 4, 10–13 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.money += …</code> |
| `plugins/rpg-mancing.js` | B-WRITE | 2, 6, 42–54, 71 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.kepiting += …</code> |
| `plugins/rpg-marketplace.js` | B-WRITE | 6–7, 10, 17, 93–94 | L6–17,88–94: constructor dan init item, money-=foodPrice/user[type]+=quantity; butuh transaksi multi-field dan kebijakan init, tidak memanggil addLimit untuk item non-limit. Contoh mutasi: <code>global.db.data.users[m.sender] = …</code> |
| `plugins/rpg-masak.js` | B-WRITE | 9, 62–64, 71–73, 80–82, 89–91, 98–100, 107–109, 116–118, 125–127, 134–136, 143–145, 152–154, 161–163, 170–172, 179–181 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.ayam -= …</code> |
| `plugins/rpg-mining.js` | B-WRITE | 5, 37, 39, 45, 49 | L5–26,39,45,49: chained initializer dan computed loss/reward; key aktual ditentukan reward() L62–85, bukan otomatis limit. Contoh mutasi: <code>global.db.data.users[m.sender] = …</code> |
| `plugins/rpg-mirror.js` | B-WRITE | 3, 5–9, 36, 42, 45, 59–60, 64 | L3–9,42,59–65: bonus acak limit+1, money/EXP, lastmirror; init/guard/penanda satu unit. Contoh mutasi: <code>user.lastmirror = …</code> |
| `plugins/rpg-monthly.js` | B-WRITE | 12, 28, 33 | L1–7,12–19,28,33: chained initializer dan user[reward] untuk EXP/money/potion/crate, tidak ada limit pada rewards saat ini. Contoh mutasi: <code>global.db.data.users[m.sender] = …</code> |
| `plugins/rpg-mulai.js` | B-WRITE | 2, 7, 23 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.rpg = …</code> |
| `plugins/rpg-mulung.js` | B-WRITE | 4, 13–17, 27–31, 33 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.botol = …</code> |
| `plugins/rpg-ngentot.js` | B-WRITE | 2, 4–5, 26, 73–78, 110 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.money += …</code> |
| `plugins/rpg-open.js` | B-WRITE | 73, 80, 96–97, 105, 110 | L20–69,73,105,110: user[reward]+=total dan user[type]-=count; key reward saat ini tidak mencakup limit. Tetap B reward manual, bukan bukti mutasi limit. Contoh mutasi: <code>user[reward] += …</code> |
| `plugins/rpg-pasar.js` | B-WRITE | 31, 71, 146–148, 153–155, 160–162, 167–169, 174–176, 181–183, 188–190, 195–197, 202–204, 209–211, 216–218, 223–225, 231–233, 238–240, 245–247, 252–254, 259–261, 266–268, 273–275, 280–282, 287–289, 294–296, 301–303, 308–310, 315–317, 322–324, 329–331, 336–338, 343–345, 432–434, 439–441, 446–448, 453–455, 460–462, 467–469, 474–476, 481–483, 488–490, 495–497, 502–504, 509–511, 517–519, 524–526, 531–533, 538–540, 545–547, 552–554, 559–561, 566–568, 573–575, 580–582, 587–589, 594–596, 601–603, 608–610, 615–617, 622–624, 629–631 | L146–345,432–631: penjualan resources mengkredit money dan mengurangi item; satu transaksi per penjualan. Baris literal buy pada source yang dikomentari tidak dihitung mutasi AST. Bukan penulis limit langsung. Contoh mutasi: <code>global.db.data.users[m.sender].money += …</code> |
| `plugins/rpg-pelabuhan.js` | B-WRITE | 3, 76–83, 99, 160 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.pelabuhanLevel = …</code> |
| `plugins/rpg-petshop.js` | B-WRITE | 4–7, 64–65, 71–72, 78–79, 85–86, 92–93, 99–100, 106–107, 113–114, 120–121, 127–128, 134–135, 141–142, 148–149 | L4–7,64–149: init equipment dan pet-=harga disertai jenisPet+=1. Satu user tetapi dua field ekonomi harus commit bersama; B tidak berarti codemod aman. Contoh mutasi: <code>global.db.data.users[m.sender].pickaxe = …</code> |
| `plugins/rpg-petualanganpremium.js` | B-WRITE | 7, 9, 57–59, 61, 73 | L7–9,57–61,73: manual user.premium guard dan rewards.money/exp/diamonds/items; metadata Fruatre.premium=true sudah ditangani handler, manual guard harus diselaraskan. Contoh mutasi: <code>user.money += …</code> |
| `plugins/rpg-phonix.js` | B-WRITE | 3, 12, 18, 28–29, 41–43, 46–48, 58 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>global.db.data.users[m.sender].money += …</code> |
| `plugins/rpg-pointxp.js` | B-WRITE | 2, 27–28 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.money -= …</code> |
| `plugins/rpg-polisi.js` | B-WRITE | 13, 94, 136 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.money += …</code> |
| `plugins/rpg-profile.js` | B-READ | 11, 25 | L11,25,28–37,53: destructuring limit dan expiry; read-only. getEntitlement menyamakan status permanen/expired. |
| `plugins/rpg-quest.js` | B-WRITE | 3, 5–6, 12, 18, 53, 58–59, 63 | L3–18,46–64: dailyQuest/lastDailyQuest, q.done=true dan reward limit+1/money/EXP. Jangan memutasi clone getUser; API quest transaction belum ada. Contoh mutasi: <code>user.dailyQuest = …</code> |
| `plugins/rpg-racing.js` | B-WRITE | 7, 13, 29–30, 43–45, 48, 51, 73–74, 79 | L13–19,43–51,73–87: reset hanya substate user.racing, bukan reset limit massal. Tetap B nested-state. Contoh mutasi: <code>user.racing = …</code> |
| `plugins/rpg-ramuan.js` | B-WRITE | 13–22, 27, 30–34, 41–43, 53, 56–60, 67–69, 79, 82–86, 93–95, 105, 108–112, 119–121, 131, 134–138, 145–147, 157, 160–164, 171–173, 183, 186–190, 197–199, 209, 212–216, 223–225, 235, 238–242, 249–251, 261, 264–268, 275–277, 291 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>global.db.data.users[m.sender].ramuan -= …</code> |
| `plugins/rpg-reedem.js` | B-WRITE | 15, 17, 25–29 | L15–29: lastcode, limit +=25, EXP/bank/money; subsistem kode statis terpisah dari root redeem. Pertahankan ejaan reedem dan semantik cooldown. Contoh mutasi: <code>user.lastcode = …</code> |
| `plugins/rpg-rift.js` | B-WRITE | 3, 6–9, 39, 64, 67–68, 79, 99–101, 121, 124–125, 139–141 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.rift = …</code> |
| `plugins/rpg-roket.js` | B-WRITE | 2, 4–5, 16, 76–79, 111 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.money += …</code> |
| `plugins/rpg-role.js` | B-WRITE | 5–6, 9–11, 74 | L5–11,74: constructor minimal dan role/level; jangan menyamakan rank RPG dengan entitlement premium. Contoh mutasi: <code>global.db.data.users[m.sender] = …</code> |
| `plugins/rpg-romawi.js` | B-WRITE | 9–10, 12–17 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>global.db.data.users[m.sender] = …</code> |
| `plugins/rpg-skill.js` | B-WRITE | 2, 6, 16, 20, 24 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.rpg.skillCooldown = …</code> |
| `plugins/rpg-slot.js` | B-WRITE | 36–37, 52, 56 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.money -= …</code> |
| `plugins/rpg-status.js` | B-READ | 4 | Pembacaan record/identitas user; arahkan ke snapshot helper dan periksa target PN/LID. Tidak ada mutasi user terdeteksi pada AST file ini. |
| `plugins/rpg-taxy.js` | B-WRITE | 2, 5, 24–26, 43 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.taxy = …</code> |
| `plugins/rpg-tower.js` | B-WRITE | 3, 6–9, 32, 40, 48, 55–57, 75–76 | L3–9,31–32,55–57: tower reset hanya floor sendiri, bukan reset kuota harian. Tetap B nested-state. Contoh mutasi: <code>user.tower = …</code> |
| `plugins/rpg-upgrade.js` | B-WRITE | 3, 29–33, 48–52, 67–71 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.fishingrod += …</code> |
| `plugins/rpg-warnet.js` | B-WRITE | 7, 84, 87–88, 95–96, 100 | L84–100: debit biaya game dan callback timeout reward; detached callback perlu ditunggu/lease eksplisit sebelum klaim perlindungan barrier reset. Contoh mutasi: <code>user.money -= …</code> |
| `plugins/rpg-work.js` | B-WRITE | 5, 8–15, 41–44 | Akses/mutasi user legacy; gunakan identitas DB terverifikasi. Perubahan selain limit memerlukan API transaksi yang belum tersedia, bukan mutasi hasil getUser(). Contoh mutasi: <code>user.lastadventure = …</code> |
| `plugins/spamtag.js` | B-READ | 21, 24 | L21,24–26: user.premium menentukan jumlah pengulangan 10/5/3, bukan debit saldo. Tetap B-read karena predicate premium dan identitas DB perlu ditinjau. |
| `plugins/sticker-audiosticker.js` | B-READ | 380, 402 | L380: fallback banned raw db.users[m.sender] di before-hook meski metadata cost1 di L402; bukan A murni. Prioritaskan snapshot extra.userData bila tersedia atau m.userJid; extra.user adalah participant grup, bukan record DB. |
| `plugins/xp-profile.js` | B-READ | 11, 21, 28 | L11,21,28: read-only saldo dan premiumTime>0; timestamp positif saja bukan entitlement aktif. |

### 5.1 Indeks mutasi lengkap B dan C

Setiap pola dikelompokkan menurut target+operator; `…` berarti RHS sengaja diringkas, **bukan kode pengganti**. Semua nomor baris awal mutasi AST dicantumkan; inisialisasi object multi-baris ditunjuk pada baris assignment awalnya. Tabel ini juga menunjukkan computed keys dan seluruh field non-limit agar migrasi tidak memotong transaksi terkait. Tabel C di atas menambah jalur file-export/dynamic/root-redeem yang tidak berbentuk user write AST.

| File | Kategori | Pola dan semua lokasi mutasi |
|---|---|---|
| `plugins/@verify.js` | B | <code>user.registered = …</code> (L5) |
| `plugins/_alert.js` | B | <code>global.db.data.users[m.sender] = …</code> (L11)<br><code>user.lastNotified = …</code> (L22) |
| `plugins/_antierror.js` | C | <code>user.money = …</code> (L17, 19)<br><code>user.health = …</code> (L22, 24)<br><code>user.exp = …</code> (L27, 29)<br><code>user.limit = …</code> (L32, 34)<br><code>user.bank = …</code> (L37, 39) |
| `plugins/_antitoxic.js` | C | <code>user.warning += …</code> (L11)<br><code>user.banned = …</code> (L14)<br><code>user.warning = …</code> (L15) |
| `plugins/_claim-limit.js` | B | <code>user[reward] += …</code> (L17)<br><code>user.lastclaim = …</code> (L21) |
| `plugins/_premium.js` | C | <code>user.role = …</code> (L10)<br><code>user.premiumTime = …</code> (L11)<br><code>user.premium = …</code> (L12) |
| `plugins/_role.js` | B | <code>user.role = …</code> (L133) |
| `plugins/afk-_afk.js` | B | <code>user.afk = …</code> (L9)<br><code>user.afkReason = …</code> (L10) |
| `plugins/afk-afk.js` | B | <code>user.afk = …</code> (L3)<br><code>user.afkReason = …</code> (L4) |
| `plugins/claimredeem.js` | B | <code>user.limit = …</code> (L28)<br><code>user.exp = …</code> (L29)<br><code>user.money = …</code> (L30)<br><code>user.lastredeem = …</code> (L32) |
| `plugins/enable.js` | B | <code>user.autolevelup = …</code> (L96) |
| `plugins/exp-unreg.js` | B | <code>user.registered = …</code> (L24) |
| `plugins/fun-angka.js` | B | <code>global.db.data.users[m.sender].exp += …</code> (L19) |
| `plugins/game-asahotak-ans.js` | B | <code>global.db.data.users[m.sender].exp += …</code> (L20) |
| `plugins/game-blackjack.js` | B | <code>global.db.data.users[conn.blackjack[m.chat].idPemain].exp += …</code> (L284) |
| `plugins/game-bom-ans.js` | B | <code>users.exp = …</code> (L39)<br><code>users.exp -= …</code> (L39)<br><code>users.exp += …</code> (L60, 82) |
| `plugins/game-caklontong_ans.js` | B | <code>global.db.data.users[m.sender].exp += …</code> (L13) |
| `plugins/game-family100_ans.js` | B | <code>users.exp += …</code> (L22) |
| `plugins/game-lengkapikalimat-ans.js` | B | <code>global.db.data.users[m.sender].exp += …</code> (L20) |
| `plugins/game-susunkata_ans.js` | B | <code>global.db.data.users[m.sender].money += …</code> (L12)<br><code>global.db.data.users[m.sender].limit += …</code> (L13) |
| `plugins/game-tebakan-ans.js` | B | <code>global.db.data.users[m.sender].exp += …</code> (L20) |
| `plugins/game-tebakanime_ans.js` | B | <code>global.db.data.users[m.sender].exp += …</code> (L23) |
| `plugins/game-tebakgambar-ans.js` | B | <code>global.db.data.users[m.sender].exp += …</code> (L20) |
| `plugins/game-tebaklirik_ans.js` | B | <code>global.db.data.users[m.sender].exp += …</code> (L19) |
| `plugins/game-tebakmakanan-ans.js` | B | <code>global.db.data.users[m.sender].exp += …</code> (L40) |
| `plugins/game-tebaktebakan_ans.js` | B | <code>global.db.data.users[m.sender].exp += …</code> (L20) |
| `plugins/game-tictactoe-ans.js` | C | <code>user.money = …</code> (L29, 61) |
| `plugins/game-togel.js` | B | <code>global.db.data.users[m.sender].koin -= …</code> (L20)<br><code>global.db.data.users[m.sender].angka = …</code> (L25)<br><code>global.db.data.users[m.sender].koin += …</code> (L48)<br><code>delete global.db.data.users[m.sender].angka</code> (L61, 67) |
| `plugins/game-war-attack.js` | C | <code>global.db.data.users[conn.war[m.chat][j].user].money -= …</code> (L42, 82, 257, 308)<br><code>global.db.data.users[conn.war[m.chat][j].user].money += …</code> (L49, 75, 250, 315) |
| `plugins/games-_tictactoe.js` | C | <code>users[room.game.playerX].exp += …</code> (L83)<br><code>users[room.game.playerO].exp += …</code> (L84)<br><code>users[winner].exp += …</code> (L86) |
| `plugins/group-tutupjam-bukajam.js` | B | <code>db.data.users[m.sender].exp += …</code> (L45) |
| `plugins/hilman.js` | B | <code>user.ownerWelcome = …</code> (L15)<br><code>global.db.data.users[m.sender] = …</code> (L16) |
| `plugins/levelup.js` | B | <code>user.level ++</code> (L24)<br><code>user.role = …</code> (L27)<br><code>user.limit = …</code> (L40)<br><code>user.money = …</code> (L41) |
| `plugins/main-daftar.js` | B | <code>global.db.data.users[JID_USER] = …</code> (L29)<br><code>user.name = …</code> (L52)<br><code>user.age = …</code> (L53)<br><code>user.regTime = …</code> (L54)<br><code>user.registered = …</code> (L55) |
| `plugins/owner-addlimit.js` | C | <code>users[who] = …</code> (L19)<br><code>users[who].limit += …</code> (L20) |
| `plugins/owner-addprem.js` | C | <code>global.db.data.users[who] = …</code> (L19)<br><code>user.premium = …</code> (L38, 61, 77)<br><code>user.premiumTime = …</code> (L39, 58, 78)<br><code>user.premiumTime += …</code> (L56) |
| `plugins/owner-banuser.js` | C | <code>users[who].banned = …</code> (L11)<br><code>users[who].banReason = …</code> (L12) |
| `plugins/owner-cheat.js` | C | <code>global.db.data.users[m.sender].money = …</code> (L4)<br><code>global.db.data.users[m.sender].limit = …</code> (L5)<br><code>global.db.data.users[m.sender].level = …</code> (L6)<br><code>global.db.data.users[m.sender].exp = …</code> (L7)<br><code>global.db.data.users[m.sender].sampah = …</code> (L8)<br><code>global.db.data.users[m.sender].potion = …</code> (L9, 14)<br><code>global.db.data.users[m.sender].common = …</code> (L10)<br><code>global.db.data.users[m.sender].uncommon = …</code> (L11)<br><code>global.db.data.users[m.sender].mythic = …</code> (L12)<br><code>global.db.data.users[m.sender].legendary = …</code> (L13)<br><code>global.db.data.users[m.sender].diamond = …</code> (L16)<br><code>global.db.data.users[m.sender].poinxp = …</code> (L18)<br><code>global.db.data.users[m.sender].bank = …</code> (L20) |
| `plugins/owner-deluser.js` | C | <code>delete global.db.data.users[user]</code> (L28) |
| `plugins/owner-unbanuser.js` | C | <code>users[who].banned = …</code> (L14)<br><code>users[who].banReason = …</code> (L15) |
| `plugins/resetlimit.js` | C | <code>data.limit = …</code> (L5) |
| `plugins/rpg-addexp.js` | C | <code>user.exp = …</code> (L16)<br><code>user.exp += …</code> (L17) |
| `plugins/rpg-addmoney.js` | C | <code>user.money = …</code> (L16)<br><code>user.money += …</code> (L17) |
| `plugins/rpg-adventure.js` | B | <code>global.db.data.users[m.sender].health -= …</code> (L48)<br><code>global.db.data.users[m.sender].exp += …</code> (L49)<br><code>global.db.data.users[m.sender].money += …</code> (L50)<br><code>global.db.data.users[m.sender].potion += …</code> (L51)<br><code>global.db.data.users[m.sender].diamond += …</code> (L52)<br><code>global.db.data.users[m.sender].emerald += …</code> (L53)<br><code>global.db.data.users[m.sender].common += …</code> (L54)<br><code>global.db.data.users[m.sender].uncommon += …</code> (L55)<br><code>global.db.data.users[m.sender].trash += …</code> (L56)<br><code>global.db.data.users[m.sender].mythic += …</code> (L57)<br><code>global.db.data.users[m.sender].legendary += …</code> (L58)<br><code>global.db.data.users[m.sender].lastadventure = …</code> (L59) |
| `plugins/rpg-airdrop.js` | B | <code>u.sampah += …</code> (L21)<br><code>u.kayu += …</code> (L22)<br><code>u.batu += …</code> (L23)<br><code>u.limit += …</code> (L31)<br><code>u.money += …</code> (L32)<br><code>u.poin += …</code> (L33)<br><code>u.money -= …</code> (L36)<br><code>u.lastclaim = …</code> (L38) |
| `plugins/rpg-atm.js` | B | <code>user.money -= …</code> (L12)<br><code>user.bank += …</code> (L13) |
| `plugins/rpg-bank-nabung.js` | B | <code>global.db.data.users[m.sender].money -= …</code> (L11)<br><code>global.db.data.users[m.sender].bank += …</code> (L12) |
| `plugins/rpg-bank.js` | B | <code>user.atm = …</code> (L19)<br><code>user.bank = …</code> (L20)<br><code>user.fullatm = …</code> (L21)<br><code>user.money = …</code> (L22)<br><code>user.chip = …</code> (L23)<br><code>user.robo = …</code> (L24) |
| `plugins/rpg-banktarik.js` | B | <code>user.bank -= …</code> (L10)<br><code>user.money += …</code> (L11) |
| `plugins/rpg-bansos.js` | B | <code>user.money -= …</code> (L12)<br><code>user.lastbansos = …</code> (L13, 17, 20)<br><code>user.money += …</code> (L15) |
| `plugins/rpg-berburu.js` | B | <code>user.banteng = …</code> (L7)<br><code>user.harimau = …</code> (L8)<br><code>user.gajah = …</code> (L9)<br><code>user.kambing = …</code> (L10)<br><code>user.panda = …</code> (L11)<br><code>user.buaya = …</code> (L12)<br><code>user.kerbau = …</code> (L13)<br><code>user.sapi = …</code> (L14)<br><code>user.monyet = …</code> (L15)<br><code>user.ayam = …</code> (L16)<br><code>user.babi = …</code> (L17)<br><code>user.babihutan = …</code> (L18)<br><code>user[dapat[0]] += …</code> (L38)<br><code>user.money += …</code> (L39)<br><code>user.exp += …</code> (L40)<br><code>user.energy -= …</code> (L41) |
| `plugins/rpg-berdagang.js` | C | <code>user.money -= …</code> (L23)<br><code>target.money -= …</code> (L24)<br><code>user.lastdagang = …</code> (L25)<br><code>user.money += …</code> (L35)<br><code>target.money += …</code> (L36) |
| `plugins/rpg-berkebun.js` | C | <code>user[key] += …</code> (L41)<br><code>user[`bibit${key}`] -= …</code> (L42)<br><code>user.lastberkebon = …</code> (L46) |
| `plugins/rpg-bossbattle.js` | B | <code>global.db.data.users[m.sender] = …</code> (L11)<br><code>user.health = …</code> (L13)<br><code>user.maxHealth = …</code> (L14)<br><code>user.exp = …</code> (L15)<br><code>user.money = …</code> (L16)<br><code>user.health -= …</code> (L33)<br><code>user.exp += …</code> (L40)<br><code>user.money += …</code> (L41) |
| `plugins/rpg-bounty.js` | B | <code>user.bounty = …</code> (L6, 52, 89)<br><code>user.lastBounty = …</code> (L7, 53)<br><code>user.healt = …</code> (L8)<br><code>user.healt += …</code> (L72)<br><code>user.bounty.hp -= …</code> (L79)<br><code>user.healt -= …</code> (L80)<br><code>user.exp = …</code> (L87)<br><code>user.money = …</code> (L88) |
| `plugins/rpg-buy.js` | C | <code>user[paymentMethod] -= …</code> (L124)<br><code>user[item] += …</code> (L125)<br><code>user[item] -= …</code> (L130)<br><code>user[paymentMethot] += …</code> (L131) |
| `plugins/rpg-cafe.js` | B | <code>user.money = …</code> (L3)<br><code>user.cafe = …</code> (L6)<br><code>user.cafe.stock -= …</code> (L58)<br><code>user.cafe.revenue += …</code> (L59)<br><code>user.money += …</code> (L60)<br><code>user.cafe.popularity += …</code> (L61, 75)<br><code>user.money -= …</code> (L70, 88)<br><code>user.cafe.level ++</code> (L71)<br><code>user.cafe.capacity += …</code> (L72)<br><code>user.cafe.maxStock *= …</code> (L73)<br><code>user.cafe.stock *= …</code> (L74)<br><code>user.cafe.upgradeCost = …</code> (L76)<br><code>user.cafe.stock += …</code> (L89)<br><code>user.cafe.menu.push({ item, price })</code> (L102)<br><code>user.cafe.name = …</code> (L130) |
| `plugins/rpg-casino.js` | B | <code>global.db.data.users[m.sender].exp -= …</code> (L17)<br><code>global.db.data.users[m.sender].exp += …</code> (L22, 25) |
| `plugins/rpg-claim.js` | B | <code>user.money = …</code> (L15)<br><code>user.exp = …</code> (L16)<br><code>user.limit = …</code> (L17)<br><code>user.potion = …</code> (L18)<br><code>user.money += …</code> (L25)<br><code>user.exp += …</code> (L26)<br><code>user.limit += …</code> (L27)<br><code>user.potion += …</code> (L28)<br><code>user.lastclaim = …</code> (L29) |
| `plugins/rpg-collect.js` | B | <code>user.money += …</code> (L9)<br><code>user.potion += …</code> (L10)<br><code>user.lastclaim = …</code> (L11) |
| `plugins/rpg-craft.js` | C | <code>user.wood -= …</code> (L73, 84, 93)<br><code>user.iron -= …</code> (L74, 85, 94, 103)<br><code>user.rock -= …</code> (L75)<br><code>user.string -= …</code> (L76, 95)<br><code>user.pickaxe = …</code> (L77)<br><code>user.pickaxedurability = …</code> (L78)<br><code>user.sword = …</code> (L86)<br><code>user.sworddurability = …</code> (L87)<br><code>user.fishingrod = …</code> (L96)<br><code>user.fishingroddurability = …</code> (L97)<br><code>user.emerald -= …</code> (L104, 113)<br><code>user.diamond -= …</code> (L105, 114)<br><code>user.armor = …</code> (L106)<br><code>user.armordurability = …</code> (L107)<br><code>user.money -= …</code> (L115)<br><code>user.atm = …</code> (L116)<br><code>user.fullatm = …</code> (L117) |
| `plugins/rpg-createakunyt.js` | B | <code>user.youtube_account = …</code> (L14) |
| `plugins/rpg-creatett.js` | B | <code>user.tiktok = …</code> (L13) |
| `plugins/rpg-duel.js` | C | <code>global.db.data.users[who] = …</code> (L26)<br><code>user.lastduel = …</code> (L54)<br><code>enemy.lastduel = …</code> (L55)<br><code>user.money = …</code> (L61, 65, 69)<br><code>enemy.money = …</code> (L62, 66, 70) |
| `plugins/rpg-dungeon.js` | C | <code>users[p].health -= …</code> (L109)<br><code>users[p].sworddurability -= …</code> (L110)<br><code>users[p].money += …</code> (L111)<br><code>users[p].exp += …</code> (L112)<br><code>users[p].trash += …</code> (L113)<br><code>users[p].potion += …</code> (L114)<br><code>users[p].diamond += …</code> (L115)<br><code>users[p].iron += …</code> (L116)<br><code>users[p].wood += …</code> (L117)<br><code>users[p].rock += …</code> (L118)<br><code>users[p].string += …</code> (L119)<br><code>users[p].common += …</code> (L120)<br><code>users[p].uncommon += …</code> (L121)<br><code>users[p].mythic += …</code> (L122)<br><code>users[p].legendary += …</code> (L123)<br><code>users[p].pet += …</code> (L124)<br><code>users[p].petfood += …</code> (L125)<br><code>users[p].lastdungeon = …</code> (L126)<br><code>users[p].health = …</code> (L128)<br><code>users[p].sword -= …</code> (L130)<br><code>users[p].sworddurability = …</code> (L131) |
| `plugins/rpg-event.js` | C | <code>user.healt = …</code> (L64)<br><code>user.money = …</code> (L65, 128)<br><code>user.exp = …</code> (L66, 129)<br><code>user.healt -= …</code> (L77)<br><code>user.limit = …</code> (L124) |
| `plugins/rpg-ewe.js` | B | <code>global.db.data.users[m.sender].money = …</code> (L3)<br><code>global.db.data.users[m.sender].warn += …</code> (L4)<br><code>global.db.data.users[m.sender].exp = …</code> (L5) |
| `plugins/rpg-ewepaksa.js` | B | <code>user.money += …</code> (L49)<br><code>user.exp += …</code> (L50)<br><code>user.ojekk += …</code> (L51)<br><code>user.lastmisi = …</code> (L70) |
| `plugins/rpg-fightnaga.js` | B | <code>global.db.data.users[m.sender].money += …</code> (L42)<br><code>global.db.data.users[m.sender].tiketcoin += …</code> (L43, 48)<br><code>global.db.data.users[m.sender].money -= …</code> (L47) |
| `plugins/rpg-freelimit.js` | B | <code>user.limit += …</code> (L9)<br><code>user.freelimit = …</code> (L10) |
| `plugins/rpg-gajian.js` | B | <code>global.db.data.users[m.sender].money += …</code> (L8)<br><code>global.db.data.users[m.sender].exp += …</code> (L9)<br><code>global.db.data.users[m.sender].lastclaim = …</code> (L11) |
| `plugins/rpg-grab.js` | B | <code>user.diamond += …</code> (L98)<br><code>user.iron += …</code> (L99)<br><code>user.gold += …</code> (L100)<br><code>user.emerald += …</code> (L101)<br><code>user.rock += …</code> (L102)<br><code>user.clay += …</code> (L103)<br><code>user.coal += …</code> (L104)<br><code>user.sand += …</code> (L105)<br><code>user.exp += …</code> (L106)<br><code>user.stamina -= …</code> (L107)<br><code>user.lastgrab = …</code> (L132) |
| `plugins/rpg-heal.js` | B | <code>user.health = …</code> (L4, 31)<br><code>user.potion = …</code> (L5)<br><code>user.cat = …</code> (L6)<br><code>user.potion -= …</code> (L29)<br><code>user.health += …</code> (L30) |
| `plugins/rpg-hero.js` | B | <code>user.exp += …</code> (L78)<br><code>user.money += …</code> (L79)<br><code>user.health = …</code> (L80)<br><code>user.stamina = …</code> (L81)<br><code>user.lastHero = …</code> (L82) |
| `plugins/rpg-hitman.js` | B | <code>user.lastmisi = …</code> (L4, 33)<br><code>user.bunuh = …</code> (L5)<br><code>user.warn = …</code> (L6)<br><code>user.exp = …</code> (L7)<br><code>user.money = …</code> (L8)<br><code>user.money += …</code> (L29)<br><code>user.exp += …</code> (L30)<br><code>user.bunuh += …</code> (L31)<br><code>user.warn += …</code> (L32) |
| `plugins/rpg-hunt.js` | B | <code>player.healt -= …</code> (L63)<br><code>player.lasthunt = …</code> (L64)<br><code>player.level -= …</code> (L69)<br><code>player.healt = …</code> (L72)<br><code>player.money += …</code> (L77)<br><code>player.exp += …</code> (L78) |
| `plugins/rpg-huntzone.js` | B | <code>global.db.data.users[m.sender] = …</code> (L5)<br><code>user.money = …</code> (L8)<br><code>user[item] = …</code> (L16)<br><code>user.money -= …</code> (L98)<br><code>user[type] += …</code> (L99) |
| `plugins/rpg-jual.js` | B | <code>user[item] -= …</code> (L35)<br><code>user.money += …</code> (L36) |
| `plugins/rpg-kandang.js` | B | <code>user[v] = …</code> (L12) |
| `plugins/rpg-karung.js` | B | <code>user.botol = …</code> (L5)<br><code>user.kardus = …</code> (L6)<br><code>user.kaleng = …</code> (L7)<br><code>user.gelas = …</code> (L8)<br><code>user.plastik = …</code> (L9) |
| `plugins/rpg-kerja.js` | B | <code>user.lastKerjaRPG = …</code> (L5, 51)<br><code>user.atm = …</code> (L50) |
| `plugins/rpg-koboy.js` | C | <code>user.lastKoboy = …</code> (L48)<br><code>db.data.users[m.sender] = …</code> (L49)<br><code>user.money = …</code> (L81)<br><code>user.exp = …</code> (L82) |
| `plugins/rpg-koin.js` | B | <code>player.money = …</code> (L33, 47)<br><code>player.exp = …</code> (L34, 48)<br><code>player.tiketcoin = …</code> (L35, 49) |
| `plugins/rpg-livett.js` | B | <code>user.tiktok.views += …</code> (L20)<br><code>user.tiktok.likes += …</code> (L21)<br><code>user.tiktok.followers += …</code> (L22)<br><code>user.tiktok.cooldown = …</code> (L23) |
| `plugins/rpg-maling.js` | B | <code>user.money += …</code> (L10)<br><code>user.exp += …</code> (L11)<br><code>user.kardus += …</code> (L12)<br><code>user.lastmaling = …</code> (L13) |
| `plugins/rpg-mancing.js` | B | <code>user.kepiting += …</code> (L42)<br><code>user.lobster += …</code> (L43)<br><code>user.udang += …</code> (L44)<br><code>user.cumi += …</code> (L45)<br><code>user.gurita += …</code> (L46)<br><code>user.buntal += …</code> (L47)<br><code>user.dory += …</code> (L48)<br><code>user.orca += …</code> (L49)<br><code>user.lumba += …</code> (L50)<br><code>user.paus += …</code> (L51)<br><code>user.hiu += …</code> (L52)<br><code>user.fishingroddurability -= …</code> (L53)<br><code>user.umpan -= …</code> (L54)<br><code>user.lastmisi = …</code> (L71) |
| `plugins/rpg-marketplace.js` | B | <code>global.db.data.users[m.sender] = …</code> (L6)<br><code>user.money = …</code> (L10)<br><code>user[item] = …</code> (L17)<br><code>user.money -= …</code> (L93)<br><code>user[type] += …</code> (L94) |
| `plugins/rpg-masak.js` | B | <code>user.ayam -= …</code> (L62, 71, 89)<br><code>user.coal -= …</code> (L63, 72, 81, 90, 99, 108, 117, 126, 135, 144, 153, 162, 171, 180)<br><code>user.ayambakar += …</code> (L64)<br><code>user.gulai += …</code> (L73)<br><code>user.sapi -= …</code> (L80, 107)<br><code>user.rendang += …</code> (L82)<br><code>user.ayamgoreng += …</code> (L91)<br><code>user.lele -= …</code> (L98, 134)<br><code>user.oporayam += …</code> (L100)<br><code>user.steak += …</code> (L109)<br><code>user.babi -= …</code> (L116)<br><code>user.babipanggang += …</code> (L118)<br><code>user.ikan -= …</code> (L125)<br><code>user.ikanbakar += …</code> (L127)<br><code>user.lelebakar += …</code> (L136)<br><code>user.nila -= …</code> (L143)<br><code>user.nilabakar += …</code> (L145)<br><code>user.bawal -= …</code> (L152)<br><code>user.bawalbakar += …</code> (L154)<br><code>user.udang -= …</code> (L161)<br><code>user.udangbakar += …</code> (L163)<br><code>user.paus -= …</code> (L170)<br><code>user.pausbakar += …</code> (L172)<br><code>user.kepiting -= …</code> (L179)<br><code>user.kepitingbakar += …</code> (L181) |
| `plugins/rpg-membunuh.js` | C | <code>global.db.data.users[m.sender] = …</code> (L11)<br><code>global.db.data.users[who] = …</code> (L18)<br><code>users[who].health -= …</code> (L36)<br><code>users[who].money -= …</code> (L37)<br><code>users[m.sender].money += …</code> (L38)<br><code>users[m.sender].lastsda = …</code> (L39) |
| `plugins/rpg-merampok.js` | C | <code>global.db.data.users[m.sender] = …</code> (L10)<br><code>global.db.data.users[who] = …</code> (L18)<br><code>users[who].money -= …</code> (L34)<br><code>users[m.sender].money += …</code> (L35)<br><code>users[m.sender].lastrampok = …</code> (L36) |
| `plugins/rpg-minecraftbattle.js` | C | <code>global.db.data.users = …</code> (L10)<br><code>global.db.data.users[m.sender] = …</code> (L21)<br><code>user.health = …</code> (L24)<br><code>user.maxHealth = …</code> (L25)<br><code>user.items = …</code> (L26)<br><code>user.exp = …</code> (L27)<br><code>user.money = …</code> (L28)<br><code>user.health -= …</code> (L48)<br><code>user.exp += …</code> (L59)<br><code>user.money += …</code> (L60) |
| `plugins/rpg-mining.js` | B | <code>global.db.data.users[m.sender] = …</code> (L5)<br><code>user[lost] -= …</code> (L39)<br><code>user[rewardItem] += …</code> (L45)<br><code>user.lastmining = …</code> (L49) |
| `plugins/rpg-mirror.js` | B | <code>user.lastmirror = …</code> (L5, 42)<br><code>user.healt = …</code> (L6, 45)<br><code>user.exp = …</code> (L7)<br><code>user.money = …</code> (L8)<br><code>user.level = …</code> (L9)<br><code>user.healt -= …</code> (L36)<br><code>user.exp += …</code> (L59)<br><code>user.money += …</code> (L60)<br><code>user.limit = …</code> (L64) |
| `plugins/rpg-monthly.js` | B | <code>global.db.data.users[m.sender] = …</code> (L12)<br><code>user[reward] = …</code> (L28)<br><code>user.lastmonthly = …</code> (L33) |
| `plugins/rpg-mulai.js` | B | <code>user.rpg = …</code> (L7) |
| `plugins/rpg-mulung.js` | B | <code>user.botol = …</code> (L13)<br><code>user.kardus = …</code> (L14)<br><code>user.kaleng = …</code> (L15)<br><code>user.gelas = …</code> (L16)<br><code>user.plastik = …</code> (L17)<br><code>user.botol += …</code> (L27)<br><code>user.kardus += …</code> (L28)<br><code>user.kaleng += …</code> (L29)<br><code>user.gelas += …</code> (L30)<br><code>user.plastik += …</code> (L31)<br><code>user.lastmulung = …</code> (L33) |
| `plugins/rpg-ngentot.js` | B | <code>user.money += …</code> (L73)<br><code>user.exp += …</code> (L74)<br><code>user.warn += …</code> (L75)<br><code>user.ngewe += …</code> (L76)<br><code>user.healt -= …</code> (L77)<br><code>user.stamina -= …</code> (L78)<br><code>user.lastngewe = …</code> (L110) |
| `plugins/rpg-open.js` | B | <code>user[reward] += …</code> (L105)<br><code>user[type] -= …</code> (L110) |
| `plugins/rpg-pasar.js` | B | <code>global.db.data.users[m.sender].money += …</code> (L147, 154, 161, 168, 175, 182, 189, 196, 203, 210, 217, 224, 232, 239, 246, 253, 260, 267, 274, 281, 288, 295, 302, 309, 316, 323, 330, 337, 344, 433, 440, 447, 454, 461, 468, 475, 482, 489, 496, 503, 510, 518, 525, 532, 539, 546, 553, 560, 567, 574, 581, 588, 595, 602, 609, 616, 623, 630)<br><code>global.db.data.users[m.sender].banteng -= …</code> (L148, 434)<br><code>global.db.data.users[m.sender].harimau -= …</code> (L155, 441)<br><code>global.db.data.users[m.sender].gajah -= …</code> (L162, 448)<br><code>global.db.data.users[m.sender].kambing -= …</code> (L169, 455)<br><code>global.db.data.users[m.sender].panda -= …</code> (L176, 462)<br><code>global.db.data.users[m.sender].buaya -= …</code> (L183, 469)<br><code>global.db.data.users[m.sender].kerbau -= …</code> (L190, 476)<br><code>global.db.data.users[m.sender].sapi -= …</code> (L197, 483)<br><code>global.db.data.users[m.sender].monyet -= …</code> (L204, 490)<br><code>global.db.data.users[m.sender].babi -= …</code> (L211, 497)<br><code>global.db.data.users[m.sender].babihutan -= …</code> (L218, 504)<br><code>global.db.data.users[m.sender].ayam -= …</code> (L225, 511)<br><code>global.db.data.users[m.sender].kepiting -= …</code> (L233, 519)<br><code>global.db.data.users[m.sender].ikan -= …</code> (L240, 526)<br><code>global.db.data.users[m.sender].dory -= …</code> (L247, 533)<br><code>global.db.data.users[m.sender].gurita -= …</code> (L254, 540)<br><code>global.db.data.users[m.sender].buntal -= …</code> (L261, 547)<br><code>global.db.data.users[m.sender].hiu -= …</code> (L268, 554)<br><code>global.db.data.users[m.sender].orca -= …</code> (L275, 561)<br><code>global.db.data.users[m.sender].lumba -= …</code> (L282, 568)<br><code>global.db.data.users[m.sender].paus -= …</code> (L289, 575)<br><code>global.db.data.users[m.sender].lobster -= …</code> (L296, 582)<br><code>global.db.data.users[m.sender].udang -= …</code> (L303, 589)<br><code>global.db.data.users[m.sender].cumi -= …</code> (L310, 596)<br><code>global.db.data.users[m.sender].botol -= …</code> (L317, 603)<br><code>global.db.data.users[m.sender].kaleng -= …</code> (L324, 610)<br><code>global.db.data.users[m.sender].kardus -= …</code> (L331, 617)<br><code>global.db.data.users[m.sender].gelas -= …</code> (L338, 624)<br><code>global.db.data.users[m.sender].plastik -= …</code> (L345, 631) |
| `plugins/rpg-pelabuhan.js` | B | <code>user.pelabuhanLevel = …</code> (L76)<br><code>user.pelabuhanMaxPenumpang = …</code> (L77)<br><code>user.pelabuhanSaldo = …</code> (L78)<br><code>user.pelabuhanPendapatanPerPenumpang = …</code> (L79)<br><code>user.pelabuhanJumlahPenumpang = …</code> (L80)<br><code>user.pelabuhanBiayaUpgrade = …</code> (L81)<br><code>user.pelabuhanLastBermain = …</code> (L82, 99)<br><code>user.pelabuhanCooldown = …</code> (L83) |
| `plugins/rpg-penjara.js` | C | <code>target.jailUntil = …</code> (L14)<br><code>user.jailUntil = …</code> (L29, 47)<br><code>user.jailUntil += …</code> (L50) |
| `plugins/rpg-petshop.js` | B | <code>global.db.data.users[m.sender].pickaxe = …</code> (L5)<br><code>global.db.data.users[m.sender].pedang = …</code> (L6)<br><code>global.db.data.users[m.sender].fishingrod = …</code> (L7)<br><code>global.db.data.users[m.sender].pet -= …</code> (L64, 71, 78, 85, 92, 99, 106, 113, 120, 127, 134, 141, 148)<br><code>global.db.data.users[m.sender].cat += …</code> (L65)<br><code>global.db.data.users[m.sender].dog += …</code> (L72)<br><code>global.db.data.users[m.sender].fox += …</code> (L79)<br><code>global.db.data.users[m.sender].horse += …</code> (L86)<br><code>global.db.data.users[m.sender].robo += …</code> (L93)<br><code>global.db.data.users[m.sender].lion += …</code> (L100)<br><code>global.db.data.users[m.sender].rhinoceros += …</code> (L107)<br><code>global.db.data.users[m.sender].dragon += …</code> (L114)<br><code>global.db.data.users[m.sender].centaur += …</code> (L121)<br><code>global.db.data.users[m.sender].kyubi += …</code> (L128)<br><code>global.db.data.users[m.sender].griffin += …</code> (L135)<br><code>global.db.data.users[m.sender].phonix += …</code> (L142)<br><code>global.db.data.users[m.sender].wolf += …</code> (L149) |
| `plugins/rpg-petualanganpremium.js` | B | <code>user.money += …</code> (L57)<br><code>user.exp += …</code> (L58)<br><code>user.diamonds += …</code> (L59)<br><code>user.items.push(rewards.rareItem)</code> (L61) |
| `plugins/rpg-phonix.js` | B | <code>global.db.data.users[m.sender].money += …</code> (L41)<br><code>global.db.data.users[m.sender].tiketcoin += …</code> (L42, 47)<br><code>global.db.data.users[m.sender].money -= …</code> (L46) |
| `plugins/rpg-pointxp.js` | B | <code>user.money -= …</code> (L27)<br><code>user[type] = …</code> (L28) |
| `plugins/rpg-polisi.js` | B | <code>user.money += …</code> (L94, 136) |
| `plugins/rpg-quest.js` | B | <code>user.dailyQuest = …</code> (L5, 12)<br><code>user.lastDailyQuest = …</code> (L6, 18)<br><code>q.done = …</code> (L53)<br><code>user.exp = …</code> (L58)<br><code>user.money = …</code> (L59)<br><code>user.limit = …</code> (L63) |
| `plugins/rpg-racing.js` | B | <code>user.racing = …</code> (L13, 79)<br><code>user.racing.car = …</code> (L29, 74)<br><code>user.racing.track = …</code> (L30)<br><code>user.racing.wins ++</code> (L43)<br><code>user.racing.coins += …</code> (L44)<br><code>user.racing.recordTime = …</code> (L45)<br><code>user.racing.losses ++</code> (L48)<br><code>user.racing.races ++</code> (L51)<br><code>user.racing.coins -= …</code> (L73) |
| `plugins/rpg-ramuan.js` | B | <code>global.db.data.users[m.sender].ramuan -= …</code> (L32, 58, 84, 110, 136, 162, 188, 214, 240, 266)<br><code>global.db.data.users[m.sender].anakrubah += …</code> (L33)<br><code>global.db.data.users[m.sender].ramuanrubahlast = …</code> (L34)<br><code>global.db.data.users[m.sender].rubah += …</code> (L42)<br><code>global.db.data.users[m.sender].anakrubah -= …</code> (L43)<br><code>global.db.data.users[m.sender].anakkuda += …</code> (L59)<br><code>global.db.data.users[m.sender].ramuankudalast = …</code> (L60)<br><code>global.db.data.users[m.sender].kuda += …</code> (L68)<br><code>global.db.data.users[m.sender].anakkuda -= …</code> (L69)<br><code>global.db.data.users[m.sender].anakserigala += …</code> (L85)<br><code>global.db.data.users[m.sender].ramuanserigalalast = …</code> (L86)<br><code>global.db.data.users[m.sender].serigala += …</code> (L94)<br><code>global.db.data.users[m.sender].anakserigala -= …</code> (L95)<br><code>global.db.data.users[m.sender].anaknaga += …</code> (L111)<br><code>global.db.data.users[m.sender].ramuannagalast = …</code> (L112)<br><code>global.db.data.users[m.sender].naga += …</code> (L120)<br><code>global.db.data.users[m.sender].anaknaga -= …</code> (L121)<br><code>global.db.data.users[m.sender].anakkyubi += …</code> (L137)<br><code>global.db.data.users[m.sender].ramuankyubilast = …</code> (L138)<br><code>global.db.data.users[m.sender].kyubi += …</code> (L146)<br><code>global.db.data.users[m.sender].anakkyubi -= …</code> (L147)<br><code>global.db.data.users[m.sender].anakcentaur += …</code> (L163)<br><code>global.db.data.users[m.sender].ramuancentaurlast = …</code> (L164)<br><code>global.db.data.users[m.sender].centaur += …</code> (L172)<br><code>global.db.data.users[m.sender].anakcentaur -= …</code> (L173)<br><code>global.db.data.users[m.sender].anakphonix += …</code> (L189)<br><code>global.db.data.users[m.sender].ramuanphonixlast = …</code> (L190)<br><code>global.db.data.users[m.sender].phonix += …</code> (L198)<br><code>global.db.data.users[m.sender].anakphonix -= …</code> (L199)<br><code>global.db.data.users[m.sender].anakgriffin += …</code> (L215)<br><code>global.db.data.users[m.sender].ramuangriffinlast = …</code> (L216)<br><code>global.db.data.users[m.sender].griffin += …</code> (L224)<br><code>global.db.data.users[m.sender].anakgriffin -= …</code> (L225)<br><code>global.db.data.users[m.sender].anakkucing += …</code> (L241)<br><code>global.db.data.users[m.sender].ramuankucinglast = …</code> (L242)<br><code>global.db.data.users[m.sender].kucing += …</code> (L250)<br><code>global.db.data.users[m.sender].anakkucing -= …</code> (L251)<br><code>global.db.data.users[m.sender].exphero += …</code> (L267)<br><code>global.db.data.users[m.sender].ramuanherolast = …</code> (L268)<br><code>global.db.data.users[m.sender].hero += …</code> (L276)<br><code>global.db.data.users[m.sender].exphero -= …</code> (L277) |
| `plugins/rpg-reedem.js` | B | <code>user.lastcode = …</code> (L17, 25)<br><code>user.exp += …</code> (L26)<br><code>user.limit += …</code> (L27)<br><code>user.bank += …</code> (L28)<br><code>user.money += …</code> (L29) |
| `plugins/rpg-resetbansos.js` | C | <code>user.lastBansos = …</code> (L11) |
| `plugins/rpg-rift.js` | B | <code>user.rift = …</code> (L6)<br><code>user.healt = …</code> (L7, 67, 124)<br><code>user.exp = …</code> (L8)<br><code>user.money = …</code> (L9)<br><code>user.rift.stage = …</code> (L39, 68, 125)<br><code>user.healt -= …</code> (L64, 121)<br><code>user.rift.stage += …</code> (L79, 101, 141)<br><code>user.exp += …</code> (L99, 139)<br><code>user.money += …</code> (L100, 140) |
| `plugins/rpg-roket.js` | B | <code>user.money += …</code> (L76)<br><code>user.exp += …</code> (L77)<br><code>user.rokets += …</code> (L78)<br><code>user.health -= …</code> (L79)<br><code>user.lastmisi = …</code> (L111) |
| `plugins/rpg-role.js` | B | <code>global.db.data.users[m.sender] = …</code> (L6)<br><code>user.level = …</code> (L10)<br><code>user.role = …</code> (L11, 74) |
| `plugins/rpg-romawi.js` | B | <code>global.db.data.users[m.sender] = …</code> (L9)<br><code>user.nama = …</code> (L12)<br><code>user.level = …</code> (L13)<br><code>user.exp = …</code> (L14)<br><code>user.gold = …</code> (L15)<br><code>user.senjata = …</code> (L16)<br><code>user.armor = …</code> (L17) |
| `plugins/rpg-sawer.js` | C | <code>user.money -= …</code> (L16)<br><code>aa.money += …</code> (L17) |
| `plugins/rpg-shop.js` | C | <code>user[paymentMethod] -= …</code> (L234)<br><code>user[item] += …</code> (L235)<br><code>user[item] -= …</code> (L240)<br><code>user[paymentMethot] += …</code> (L241) |
| `plugins/rpg-simulator.js` | C | <code>_db[id].money -= …</code> (L167, 177, 187, 197, 207) |
| `plugins/rpg-skill.js` | B | <code>user.rpg.skillCooldown = …</code> (L6, 24)<br><code>user.rpg.hp += …</code> (L16)<br><code>user.rpg.gold += …</code> (L20) |
| `plugins/rpg-slot.js` | B | <code>user.money -= …</code> (L37)<br><code>user.money += …</code> (L52, 56) |
| `plugins/rpg-taxy.js` | B | <code>user.taxy = …</code> (L5)<br><code>user.money += …</code> (L24)<br><code>user.exp += …</code> (L25)<br><code>user.taxy += …</code> (L26)<br><code>user.lastmisi = …</code> (L43) |
| `plugins/rpg-tower.js` | B | <code>user.tower = …</code> (L6)<br><code>user.healt = …</code> (L7, 75)<br><code>user.exp = …</code> (L8)<br><code>user.money = …</code> (L9)<br><code>user.tower.floor = …</code> (L32, 76)<br><code>user.healt += …</code> (L40)<br><code>user.healt -= …</code> (L48)<br><code>user.exp += …</code> (L55)<br><code>user.money += …</code> (L56)<br><code>user.tower.floor += …</code> (L57) |
| `plugins/rpg-transfer.js` | C | <code>senderData[item] -= …</code> (L64)<br><code>receiverData[item] = …</code> (L65)<br><code>receiverData[item] += …</code> (L66) |
| `plugins/rpg-upgrade.js` | B | <code>user.fishingrod += …</code> (L29)<br><code>user.kayu -= …</code> (L30, 49, 69)<br><code>user.string -= …</code> (L31)<br><code>user.money -= …</code> (L32, 51, 70)<br><code>user.fishingroddurability = …</code> (L33)<br><code>user.pickaxe += …</code> (L48)<br><code>user.batu -= …</code> (L50)<br><code>user.pickaxedurability = …</code> (L52)<br><code>user.sword += …</code> (L67)<br><code>user.iron -= …</code> (L68)<br><code>user.sworddurability = …</code> (L71) |
| `plugins/rpg-warnet.js` | B | <code>user.money -= …</code> (L84)<br><code>user.isPlaying = …</code> (L87, 95)<br><code>user.currentGame = …</code> (L88, 96)<br><code>user.money += …</code> (L100) |
| `plugins/rpg-work.js` | B | <code>user.lastadventure = …</code> (L8, 44)<br><code>user.healt = …</code> (L9)<br><code>user.exp = …</code> (L10)<br><code>user.money = …</code> (L11)<br><code>user.armor = …</code> (L12)<br><code>user.kucing = …</code> (L13)<br><code>user.anjing = …</code> (L14)<br><code>user.kuda = …</code> (L15)<br><code>user.healt -= …</code> (L41)<br><code>user.exp += …</code> (L42)<br><code>user.money += …</code> (L43) |

### 5.2 Fokus saldo limit: rekonsiliasi audit sebelumnya

Dua puluh penulis/inisialisator limit audit historis tetap ditemukan (20 path unik), serta tujuh pembaca saldo (7 path unik). Penghapusan akun dan perubahan entitlement dihitung terpisah, bukan diabaikan. Audit lama bukan daftar seluruh pemakai users/reward non-limit.

| File penulis/init limit | Kategori 4A | Lokasi sumber inti |
|---|---|---|
| `plugins/_antierror.js` | C | 17, 19, 22, 24, 27, 29, 31–34, 37, 39 |
| `plugins/_claim-limit.js` | B | 8, 17, 21 |
| `plugins/claimredeem.js` | B | 28–30, 32, 36 |
| `plugins/game-susunkata_ans.js` | B | 12–13 |
| `plugins/levelup.js` | B | 24, 27, 40–41 |
| `plugins/main-daftar.js` | B | 29, 52–55 |
| `plugins/owner-addlimit.js` | C | 19–20 |
| `plugins/owner-addprem.js` | C | 19, 38–39, 56, 58, 61, 77–78 |
| `plugins/owner-cheat.js` | C | 4–14, 16, 18, 20 |
| `plugins/resetlimit.js` | C | 5 |
| `plugins/rpg-airdrop.js` | B | 21–23, 30–33, 36, 38 |
| `plugins/rpg-buy.js` | C | 123–125, 129–131 |
| `plugins/rpg-claim.js` | B | 15–18, 25–29 |
| `plugins/rpg-event.js` | C | 64–66, 77, 124, 128–129 |
| `plugins/rpg-freelimit.js` | B | 7, 9–10 |
| `plugins/rpg-mirror.js` | B | 5–9, 36, 42, 45, 59–60, 64 |
| `plugins/rpg-quest.js` | B | 5–6, 12, 18, 53, 58–59, 63 |
| `plugins/rpg-reedem.js` | B | 17, 25–29 |
| `plugins/rpg-shop.js` | C | 233–235, 239–241 |
| `plugins/rpg-transfer.js` | C | 59, 64–66 |

Tujuh pembaca saldo: `plugins/info-toplimit.js`, `plugins/main-limit.js`, `plugins/menu.js`, `plugins/rpg-inventory.js`, `plugins/rpg-leaderboard.js`, `plugins/rpg-profile.js`, `plugins/xp-profile.js`. `owner-deluser.js` menghapus keseluruhan akun; `_premium.js` mengubah entitlement; `set-redeem.js` hanya konfigurasi hadiah. Tidak satu pun boleh disamakan dengan deklarasi metadata atau dihilangkan dari backlog.

## 6. Kategori A — tidak perlu migrasi biaya metadata

Tabel berikut hanya metadata-only, tanpa akses users/mutasi manual yang relevan. A1 tidak memerlukan pengurangan limit manual; A0/AP tetap gratis/premium sesuai metadata. Pengecualian A-Q sudah dikarantina dan tidak dihitung sebagai modul loadable. Pembayaran metadata yang ada pada B/C tetap dicatat dalam manifest.

| File | Subtipe | Deklarasi dan baris |
|---|---|---|
| `plugins/ai-bard.js` | A1 | <code>handler.limit = true</code> (L30) |
| `plugins/ai-blackbox.js` | A1 | <code>handler.limit = true</code> (L85) |
| `plugins/ai-bocchi.js` | A1 | <code>handler.limit = true</code> (L124) |
| `plugins/ai-claila.js` | A1 | <code>handler.limit = true</code> (L52) |
| `plugins/ai-dolphin.js` | A1 | <code>handler.limit = true</code> (L20) |
| `plugins/ai-editimage.js` | A1 | <code>handler.limit = true</code> (L96) |
| `plugins/ai-elaina.js` | A1 | <code>handler.limit = true</code> (L121) |
| `plugins/ai-epsilon.js` | A1 | <code>handler.limit = true</code> (L31) |
| `plugins/ai-felo.js` | A1 | <code>handler.limit = true</code> (L29) |
| `plugins/ai-flux.js` | A1 | <code>handler.limit = true</code> (L60) |
| `plugins/ai-gita.js` | A1 | <code>handler.limit = true</code> (L22) |
| `plugins/ai-gptprompt.js` | A1 | <code>handler.limit = true</code> (L35) |
| `plugins/ai-hoshino.js` | A1 | <code>handler.limit = true</code> (L129) |
| `plugins/ai-hutao.js` | A-Q | <code>handler.limit = true</code> (L128) |
| `plugins/ai-hyper.js` | AP | <code>handler.premium = true</code> (L30)<br><code>handler.limit = false</code> (L31) |
| `plugins/ai-jeeves.js` | A1 | <code>handler.limit = true</code> (L22) |
| `plugins/ai-kimi.js` | A1 | <code>handler.limit = true</code> (L17) |
| `plugins/ai-kita.js` | A1 | <code>handler.limit = true</code> (L119) |
| `plugins/ai-kurumi.js` | A1 | <code>handler.limit = true</code> (L37) |
| `plugins/ai-nanobana.js` | A1 | <code>handler.limit = true</code> (L55) |
| `plugins/ai-nijika.js` | A1 | <code>handler.limit = true</code> (L123) |
| `plugins/ai-openai.js` | A1 | <code>handler.limit = true</code> (L57) |
| `plugins/ai-powerbrain.js` | A1 | <code>handler.limit = true</code> (L26) |
| `plugins/ai-public.js` | A1 | <code>handler.limit = true</code> (L26) |
| `plugins/ai-quilbot.js` | A1 | <code>handler.limit = true</code> (L26) |
| `plugins/ai-realtime.js` | A1 | <code>handler.limit = true</code> (L30) |
| `plugins/ai-ryo.js` | A1 | <code>handler.limit = true</code> (L125) |
| `plugins/ai-text2img.js` | A1 | <code>handler.limit = true</code> (L28) |
| `plugins/ai-veo.js` | A1 | <code>handler.limit = true</code> (L129) |
| `plugins/ai-waguri.js` | A1 | <code>handler.limit = true</code> (L121) |
| `plugins/ai.js` | A1 | <code>handler.limit = true</code> (L85) |
| `plugins/anilist.js` | A0 | <code>handler.limit = false</code> (L274) |
| `plugins/anime-bluearchive.js` | A1 | <code>handler.limit = true</code> (L34) |
| `plugins/anime-fanart.js` | A0 | <code>handler.limit = false</code> (L18)<br><code>handler.premium = false</code> (L19) |
| `plugins/anime-imagesearch.js` | A0 | <code>handler.limit = false</code> (L52) |
| `plugins/anime-random.js` | A1 | <code>handler.limit = true</code> (L354) |
| `plugins/anime-waifu3.js` | A1 | <code>handler.limit = true</code> (L22) |
| `plugins/animequotes.js` | A0 | <code>handler.limit = false</code> (L56) |
| `plugins/anyabrat.js` | A1 | <code>handler.limit = true</code> (L42) |
| `plugins/artinama.js` | A1 | <code>handler.limit = true</code> (L25) |
| `plugins/ayat-kursi.js` | A1 | <code>handler.limit = true</code> (L21) |
| `plugins/brat.js` | A1 | <code>handler.limit = true</code> (L44) |
| `plugins/bratcolor.js` | A1 | <code>hilman.limit = true</code> (L58) |
| `plugins/brathd.js` | A1 | <code>handler.limit = true</code> (L40) |
| `plugins/bratvid.js` | A1 | <code>handler.limit = true</code> (L36) |
| `plugins/cekqr.js` | A1 | <code>handler.limit = true</code> (L50) |
| `plugins/doa.js` | A1 | <code>handler.limit = true</code> (L30) |
| `plugins/download-Xhs.js` | A1 | <code>handler.limit = true</code> (L75) |
| `plugins/download-yt5so.js` | A1 | <code>handler.limit = true</code> (L74) |
| `plugins/downloader-aio.js` | A1 | <code>handler.limit = true</code> (L34) |
| `plugins/downloader-aio2.js` | A1 | <code>handler.limit = true</code> (L38) |
| `plugins/downloader-blibili.js` | A1 | <code>handler.limit = true</code> (L129) |
| `plugins/downloader-capcut.js` | A0 | <code>handler.limit = false</code> (L53) |
| `plugins/downloader-douyin.js` | A1 | <code>handler.limit = true</code> (L59) |
| `plugins/downloader-facebook.js` | A1 | <code>handler.limit = true</code> (L85) |
| `plugins/downloader-gdrive.js` | A1 | <code>handler.limit = true</code> (L32) |
| `plugins/downloader-gitclone.js` | A1 | <code>handler.limit = true</code> (L16) |
| `plugins/downloader-ig.js` | A1 | <code>handler.limit = true</code> (L57) |
| `plugins/downloader-igaudio.js` | A1 | <code>handler.limit = true</code> (L69) |
| `plugins/downloader-igstory.js` | A1 | <code>handler.limit = true</code> (L58) |
| `plugins/downloader-instatiktok.js` | A1 | <code>handler.limit = true</code> (L74) |
| `plugins/downloader-mediafire.js` | A1 | <code>handler.limit = true</code> (L50) |
| `plugins/downloader-play2.js` | A1 | <code>handler.limit = true</code> (L39) |
| `plugins/downloader-sfile.js` | A1 | <code>handler.limit = true</code> (L21) |
| `plugins/downloader-soundcloud.js` | A1 | <code>handler.limit = true</code> (L41) |
| `plugins/downloader-spotify.js` | A1 | <code>handler.limit = true</code> (L40) |
| `plugins/downloader-spotify2.js` | A0 | <code>handler.limit = false</code> (L51) |
| `plugins/downloader-threads.js` | A1 | <code>handler.limit = true</code> (L66) |
| `plugins/downloader-tiktok.js` | A1 | <code>handler.limit = true</code> (L137) |
| `plugins/downloader-ttmusic.js` | A1 | <code>handler.limit = true</code> (L70) |
| `plugins/downloader-twitter.js` | A1 | <code>handler.limit = true</code> (L90) |
| `plugins/downloader-videy.js` | AP | <code>handler.premium = true</code> (L29) |
| `plugins/emojigif.js` | A1 | <code>handler.limit = true</code> (L32) |
| `plugins/fontsearch.js` | A1 | <code>handler.limit = true</code> (L31) |
| `plugins/fun-alay.js` | A1 | <code>handler.limit = true</code> (L21) |
| `plugins/fun-bisakah.js` | A0 | <code>handler.premium = false</code> (L12) |
| `plugins/fun-kematian.js` | A0 | <code>handler.limit = false</code> (L33) |
| `plugins/fun-mimpi.js` | A1 | <code>handler.limit = 1</code> (L193) |
| `plugins/fun-ramalan.js` | A0 | <code>handler.limit = false</code> (L24) |
| `plugins/fun-seberapagila.js` | A0 | <code>handler.limit = false</code> (L26) |
| `plugins/fun-simi.js` | A1 | <code>handler.limit = true</code> (L63) |
| `plugins/fun-suratcinta.js` | A0 | <code>handler.limit = false</code> (L40) |
| `plugins/funcek.js` | A1 | <code>handler.limit = true</code> (L127) |
| `plugins/game-asahotak-hint.js` | A1 | <code>handler.limit = true</code> (L9) |
| `plugins/game-caklontong_hint.js` | A1 | <code>handler.limit = true</code> (L12) |
| `plugins/game-genshinprofile.js` | A0 | <code>handler.limit = false</code> (L51) |
| `plugins/game-maths.js` | A0 | <code>handler.limit = false</code> (L82) |
| `plugins/game-siapakahaku_hint.js` | A1 | <code>handler.limit = true</code> (L12) |
| `plugins/game-susunkata.js` | A1 | <code>handler.limit = true</code> (L35) |
| `plugins/game-tebakaml_hint.js` | A1 | <code>handler.limit = true</code> (L11) |
| `plugins/game-tebakan-hint.js` | A1 | <code>handler.limit = true</code> (L9) |
| `plugins/game-tebakanime_hint.js` | A1 | <code>handler.limit = true</code> (L11) |
| `plugins/game-tebakbendera.js` | A0 | <code>handler.limit = false</code> (L97) |
| `plugins/game-tebakbola.js` | A0 | <code>handler.limit = false</code> (L89) |
| `plugins/game-tebakff.js` | A0 | <code>handler.limit = false</code> (L89) |
| `plugins/game-tebakgambar-hint.js` | A1 | <code>handler.limit = true</code> (L9) |
| `plugins/game-tebakgame_hint.js` | A1 | <code>handler.limit = true</code> (L9) |
| `plugins/game-tebakjkt.js` | A0 | <code>handler.limit = false</code> (L102) |
| `plugins/game-tebakkartun.js` | A0 | <code>handler.limit = false</code> (L99) |
| `plugins/game-tebakkimia.js` | A0 | <code>handler.limit = false</code> (L86) |
| `plugins/game-tebaklagu.js` | A0 | <code>handler.limit = false</code> (L120) |
| `plugins/game-tebaklirik_hint.js` | A1 | <code>handler.limit = true</code> (L9) |
| `plugins/game-tebaklogo_hint.js` | A1 | <code>handler.limit = true</code> (L9) |
| `plugins/game-tebakmakanan-hint.js` | A1 | <code>handler.limit = true</code> (L9) |
| `plugins/game-tebaksurah.js` | A0 | <code>handler.limit = false</code> (L121) |
| `plugins/game-tebaktebakan_hint.js` | A1 | <code>handler.limit = true</code> (L9) |
| `plugins/gemtts.js` | A0 | <code>handler.limit = false</code> (L153) |
| `plugins/group-delete.js` | A0 | <code>handler.limit = false</code> (L17) |
| `plugins/group-kick.js` | A0 | <code>handler.premium = false</code> (L55) |
| `plugins/imgprompt.js` | A1 | <code>handler.limit = true</code> (L38) |
| `plugins/info-bmkggempa.js` | A0 | <code>handler.limit = false</code> (L41) |
| `plugins/info-callingcode.js` | A1 | <code>handler.limit = true</code> (L37) |
| `plugins/info-liburnasional.js` | A0 | <code>handler.limit = false</code> (L52) |
| `plugins/info-listheroml.js` | A0 | <code>handler.limit = false</code> (L134) |
| `plugins/info-market.js` | A1 | <code>handler.limit = true</code> (L72) |
| `plugins/info-script.js` | A0 | <code>handler.limit = false</code> (L35) |
| `plugins/internet-Tafsir.js` | A0 | <code>handler.limit = false</code> (L49) |
| `plugins/internet-berita.js` | A1 | <code>handler.limit = true</code> (L55) |
| `plugins/internet-dafont.js` | A1 | <code>handler.limit = true</code> (L57) |
| `plugins/internet-gimg.js` | A1 | <code>handler.limit = true</code> (L24) |
| `plugins/internet-github-trend.js` | A0 | <code>handler.limit = false</code> (L58) |
| `plugins/internet-google-img.js` | A0 | <code>handler.limit = false</code> (L40) |
| `plugins/internet-groupsearch.js` | AP | <code>handler.premium = true</code> (L49) |
| `plugins/internet-kbbi.js` | A1 | <code>handler.limit = true</code> (L28) |
| `plugins/internet-kompas.js` | A1 | <code>handler.limit = true</code> (L28) |
| `plugins/internet-mangga-pop.js` | A0 | <code>handler.limit = false</code> (L78) |
| `plugins/internet-misteri.js` | A0 | <code>handler.limit = false</code> (L50) |
| `plugins/internet-mltour.js` | A0 | <code>handler.limit = false</code> (L137) |
| `plugins/internet-pinterest.js` | A1 | <code>handler.limit = true</code> (L99) |
| `plugins/internet-pinterest2.js` | A1 | <code>handler.limit = 1</code> (L141) |
| `plugins/internet-pinvideo.js` | A1 | <code>handler.limit = true</code> (L111) |
| `plugins/internet-pixiv.js` | A1 | <code>handler.limit = true</code> (L50) |
| `plugins/internet-playstore.js` | A0 | <code>handler.limit = false</code> (L67) |
| `plugins/internet-roblox.js` | A0 | <code>handler.limit = false</code> (L118) |
| `plugins/internet-surah.js` | A0 | <code>handler.limit = false</code> (L110) |
| `plugins/internet-telegramch.js` | A1 | <code>handler.limit = true</code> (L88) |
| `plugins/islam-kisahnabi.js` | A1 | <code>handler.limit = true</code> (L25) |
| `plugins/islam-murotal.js` | A0 | <code>handler.premium = false</code> (L56) |
| `plugins/komiku.js` | A1 | <code>handler.limit = true</code> (L143) |
| `plugins/ktpmaker.js` | A1 | <code>handler.limit = true</code> (L57) |
| `plugins/lahelu.js` | A1 | <code>handler.limit = true</code> (L38) |
| `plugins/lirik.js` | A0 | <code>handler.limit = false</code> (L43) |
| `plugins/maker-cewekbrat.js` | A1 | <code>handler.limit = true</code> (L23) |
| `plugins/maker-codesnap.js` | A1 | <code>handler.limit = true</code> (L21) |
| `plugins/maker-fakediscoard.js` | A1 | <code>handler.limit = true</code> (L74) |
| `plugins/maker-fakestory.js` | A1 | <code>handler.limit = true</code> (L42) |
| `plugins/maker-faketiktok.js` | A1 | <code>handler.limit = true</code> (L53) |
| `plugins/maker-faketweet.js` | A1 | <code>handler.limit = true</code> (L38) |
| `plugins/maker-hitamkan.js` | A1 | <code>handler.limit = true</code> (L78) |
| `plugins/maker-ipqc.js` | A1 | <code>handler.limit = true</code> (L21) |
| `plugins/maker-mpls.js` | A1 | <code>handler.limit = true</code> (L35) |
| `plugins/maker-pixelglitch.js` | A0 | <code>handler.premium = false</code> (L30)<br><code>handler.limit = false</code> (L31) |
| `plugins/maker-sdmtinggi.js` | A1 | <code>handler.limit = true</code> (L41) |
| `plugins/maker-sertifikatcinta.js` | A0 | <code>handler.limit = false</code> (L64) |
| `plugins/maker-sertifikatlemot.js` | A0 | <code>handler.limit = false</code> (L60) |
| `plugins/maker-sertifitolol.js` | A1 | <code>handler.limit = true</code> (L27) |
| `plugins/maker-textlogo.js` | A1 | <code>handler.limit = true</code> (L54) |
| `plugins/maker-toblonde.js` | A1 | <code>handler.limit = true</code> (L78) |
| `plugins/maker-tweet.js` | A0 | <code>handler.limit = false</code> (L57) |
| `plugins/maker-ytcomment.js` | A1 | <code>handler.limit = true</code> (L36) |
| `plugins/msgch.js` | AP | <code>handler.premium = true</code> (L34) |
| `plugins/nsfw-anu.js` | AP | <code>handler.premium = true</code> (L57) |
| `plugins/nsfw-nhentai.js` | AP | <code>handler.limit = false</code> (L53)<br><code>handler.premium = true</code> (L54) |
| `plugins/nsfw-paptt.js` | AP | <code>handler.premium = true</code> (L15) |
| `plugins/nsfw-random.js` | AP | <code>handler.premium = true</code> (L24) |
| `plugins/nsfw-rule34.js` | AP | <code>handler.premium = true</code> (L31)<br><code>handler.limit = false</code> (L32) |
| `plugins/nsfw-videobkp.js` | AP | <code>handler.premium = true</code> (L50) |
| `plugins/nsfw-waifu.js` | AP | <code>handler.premium = true</code> (L20) |
| `plugins/nsfw-wecchi.js` | AP | <code>handler.premium = true</code> (L31)<br><code>handler.limit = false</code> (L32) |
| `plugins/nsfw-wfauzuri.js` | AP | <code>handler.premium = true</code> (L31)<br><code>handler.limit = false</code> (L32) |
| `plugins/nsfw-whentai.js` | A1 | <code>handler.premium = true</code> (L27)<br><code>handler.limit = true</code> (L28) |
| `plugins/nsfw-wmaid.js` | AP | <code>handler.premium = true</code> (L27)<br><code>handler.limit = false</code> (L28) |
| `plugins/nsfw-wmilf.js` | AP | <code>handler.premium = true</code> (L31)<br><code>handler.limit = false</code> (L32) |
| `plugins/nsfw-wneko.js` | A1 | <code>handler.premium = true</code> (L31)<br><code>handler.limit = true</code> (L32) |
| `plugins/nsfw-woppai.js` | A1 | <code>handler.premium = true</code> (L27)<br><code>handler.limit = true</code> (L28) |
| `plugins/nsfw-woral.js` | A1 | <code>handler.premium = true</code> (L26)<br><code>handler.limit = true</code> (L27) |
| `plugins/nsfw.js` | A1 | <code>handler.limit = true</code> (L70)<br><code>handler.premium = true</code> (L71) |
| `plugins/nsfwstiker.js` | A1 | <code>handler.limit = true</code> (L86)<br><code>handler.premium = true</code> (L87) |
| `plugins/panel-cadmin.js` | AP | <code>handler.premium = true</code> (L100) |
| `plugins/panel-cpanel.js` | AP | <code>handler.premium = true</code> (L185) |
| `plugins/panel-listadmin.js` | AP | <code>handler.premium = true</code> (L55) |
| `plugins/panel-listpanel.js` | AP | <code>handler.premium = true</code> (L73) |
| `plugins/papayang.js` | A1 | <code>handler.limit = true</code> (L20) |
| `plugins/pindl.js` | A1 | <code>handler.limit = true</code> (L58) |
| `plugins/pindl2.js` | A1 | <code>handler.limit = true</code> (L59) |
| `plugins/playncs.js` | A1 | <code>handler.limit = true</code> (L195) |
| `plugins/qbz.js` | A1 | <code>handler.limit = true</code> (L891) |
| `plugins/qc2.js` | A1 | <code>handler.limit = true</code> (L108) |
| `plugins/quotes-bucin.js` | A1 | <code>handler.limit = true</code> (L18) |
| `plugins/quotes-pantun.js` | A1 | <code>handler.limit = true</code> (L41) |
| `plugins/quotes-sadboy.js` | A0 | <code>handler.limit = false</code> (L32) |
| `plugins/random-asupan.js` | A0 | <code>handler.premium = false</code> (L8) |
| `plugins/random-cecanchina.js` | A1 | <code>handler.limit = true</code> (L16) |
| `plugins/random-cecanindo.js` | A1 | <code>handler.limit = true</code> (L16) |
| `plugins/random-cecanjapan.js` | A1 | <code>handler.limit = true</code> (L16) |
| `plugins/random-cecankorea.js` | A1 | <code>handler.limit = true</code> (L16) |
| `plugins/random-cecanthailand.js` | A1 | <code>handler.limit = true</code> (L14) |
| `plugins/random-cecanvietnam.js` | A1 | <code>handler.limit = true</code> (L14) |
| `plugins/random-papayang.js` | A1 | <code>handler.limit = true</code> (L19) |
| `plugins/random-ppcp.js` | A1 | <code>handler.limit = true</code> (L25) |
| `plugins/randomname.js` | A1 | <code>handler.limit = true</code> (L114) |
| `plugins/reactch.js` | AP | <code>handler.premium = true</code> (L21) |
| `plugins/renungan.js` | A1 | <code>handler.premium = false</code> (L9)<br><code>handler.limit = true</code> (L13) |
| `plugins/ringtone.js` | A1 | <code>handler.limit = true</code> (L48) |
| `plugins/roboguru.js` | A1 | <code>handler.limit = true</code> (L41) |
| `plugins/search-applemusic.js` | A1 | <code>handler.limit = true</code> (L42) |
| `plugins/search-carigrup.js` | A1 | <code>handler.limit = true</code> (L113)<br><code>handler.premium = true</code> (L114) |
| `plugins/search-douyinsearch.js` | A1 | <code>handler.limit = true</code> (L34) |
| `plugins/search-drama.js` | A1 | <code>handler.limit = true</code> (L155) |
| `plugins/search-jobstreetsearch.js` | A1 | <code>handler.limit = true</code> (L53) |
| `plugins/search-kodepos.js` | A1 | <code>handler.limit = true</code> (L128) |
| `plugins/search-kurogaze.js` | A1 | <code>handler.limit = true</code> (L43) |
| `plugins/search-resep.js` | A0 | <code>handler.limit = false</code> (L43) |
| `plugins/search-soundmeme.js` | A0 | <code>handler.limit = false</code> (L181) |
| `plugins/search-spotify.js` | A1 | <code>handler.limit = true</code> (L45) |
| `plugins/search-stickerly.js` | A1 | <code>handler.limit = true</code> (L71) |
| `plugins/search-tiktok.js` | A1 | <code>handler.limit = true</code> (L66) |
| `plugins/search-uptodown.js` | A0 | <code>handler.limit = false</code> (L129) |
| `plugins/search-webton.js` | A1 | <code>handler.limit = true</code> (L44) |
| `plugins/search-wiki.js` | A0 | <code>handler.limit = false</code> (L74) |
| `plugins/searchcode.js` | A0 | <code>handler.limit = false</code> (L53) |
| `plugins/sertifikat-darksistem.js` | A1 | <code>handler.limit = true</code> (L29) |
| `plugins/sound-mangkane1.js` | A0 | <code>handler.limit = false</code> (L21) |
| `plugins/sound-mangkane2.js` | A0 | <code>handler.limit = false</code> (L20) |
| `plugins/sound-music.js` | A0 | <code>handler.limit = false</code> (L47) |
| `plugins/sound-sad.js` | A1 | <code>handler.limit = true</code> (L30) |
| `plugins/sound.js` | A0 | <code>handler.limit = false</code> (L24) |
| `plugins/soundmeme.js` | A1 | <code>handler.limit = true</code> (L92) |
| `plugins/stalk-ig.js` | A1 | <code>handler.limit = true</code> (L46) |
| `plugins/stalk-ml.js` | A0 | <code>handler.limit = false</code> (L83) |
| `plugins/stalk-roblox.js` | A1 | <code>handler.limit = true</code> (L49) |
| `plugins/stalk-ttstalk.js` | A1 | <code>handler.limit = true</code> (L49) |
| `plugins/stalk-twitter.js` | A1 | <code>handler.limit = true</code> (L111) |
| `plugins/sticker-animebrat.js` | A1 | <code>handler.limit = true</code> (L41) |
| `plugins/sticker-animebrat2.js` | A1 | <code>handler.limit = true</code> (L37) |
| `plugins/sticker-attp.js` | A0 | <code>handler.limit = false</code> (L180) |
| `plugins/sticker-brat2.js` | A1 | <code>handler.limit = true</code> (L25) |
| `plugins/sticker-brat3.js` | A1 | <code>handler.premium = false</code> (L107)<br><code>handler.limit = true</code> (L108) |
| `plugins/sticker-bratvid2.js` | A1 | <code>handler.limit = true</code> (L56) |
| `plugins/sticker-emojimix.js` | A1 | <code>handler.limit = true</code> (L25) |
| `plugins/sticker-fstik.js` | AP | <code>handler.premium = true</code> (L322) |
| `plugins/sticker-meme.js` | A1 | <code>handler.limit = true</code> (L62) |
| `plugins/sticker-qc.js` | A1 | <code>handler.limit = true</code> (L67) |
| `plugins/sticker-ryoyamada.js` | A0 | <code>handler.limit = false</code> (L31) |
| `plugins/sticker-search.js` | A1 | <code>handler.limit = true</code> (L55) |
| `plugins/sticker-telegram.js` | AP | <code>handler.limit = false</code> (L52)<br><code>handler.premium = true</code> (L53) |
| `plugins/sticker-tenor.js` | A1 | <code>handler.limit = true</code> (L48) |
| `plugins/sticker-toimg.js` | A1 | <code>handler.limit = true</code> (L61) |
| `plugins/sticker-tovideo.js` | A1 | <code>handler.limit = 2</code> (L29) |
| `plugins/sticker-wm.js` | AP | <code>handler.premium = true</code> (L28) |
| `plugins/stickerly.js` | A1 | <code>handler.limit = true</code> (L151) |
| `plugins/stikwiki.js` | A1 | <code>handler.limit = true</code> (L41) |
| `plugins/store-addlist.js` | A0 | <code>handler.limit = false</code> (L128) |
| `plugins/story-anime.js` | A1 | <code>handler.limit = true</code> (L9) |
| `plugins/tafsirmimpi.js` | A1 | <code>handler.limit = true</code> (L33) |
| `plugins/tebak-game.js` | A0 | <code>handler.limit = false</code> (L95) |
| `plugins/tebakwarna.js` | A0 | <code>handler.limit = false</code> (L104) |
| `plugins/tempmail.js` | AP | <code>handler.premium = true</code> (L156) |
| `plugins/tohijab.js` | A1 | <code>handlerHijab.limit = true</code> (L59) |
| `plugins/tool-cekhost.js` | A0 | <code>handler.limit = false</code> (L300) |
| `plugins/tool-chord.js` | A1 | <code>handler.limit = true</code> (L29) |
| `plugins/tool-ip.js` | A1 | <code>handler.limit = true</code> (L18) |
| `plugins/tool-morse.js` | A0 | <code>handler.limit = false</code> (L63) |
| `plugins/tool-spamwa.js` | A1 | <code>handler.limit = 10</code> (L32) |
| `plugins/tool-uppastebin.js` | A0 | <code>handler.limit = false</code> (L34) |
| `plugins/tool-ytstalk.js` | A1 | <code>handler.limit = true</code> (L42) |
| `plugins/tools-ascii.js` | A1 | <code>handler.limit = true</code> (L161) |
| `plugins/tools-breach.js` | A1 | <code>handler.limit = true</code> (L87) |
| `plugins/tools-catbox.js` | A1 | <code>handler.limit = true</code> (L37) |
| `plugins/tools-cekresi.js` | A1 | <code>handler.limit = true</code> (L180) |
| `plugins/tools-cekweb.js` | A0 | <code>handler.limit = false</code> (L45) |
| `plugins/tools-codepromt.js` | A1 | <code>handler.limit = true</code> (L179) |
| `plugins/tools-ekspedisilist.js` | A0 | <code>handler.limit = false</code> (L18) |
| `plugins/tools-encode.js` | A0 | <code>handler.limit = false</code> (L77) |
| `plugins/tools-hapuswm.js` | A1 | <code>handler.limit = true</code> (L68) |
| `plugins/tools-hd.js` | A1 | <code>handler.limit = true</code> (L43) |
| `plugins/tools-hdvid.js` | A1 | <code>handler.limit = true</code> (L89) |
| `plugins/tools-image.js` | A1 | <code>handler.limit = true</code> (L57) |
| `plugins/tools-logopronhub.js` | A0 | <code>handler.limit = false</code> (L78) |
| `plugins/tools-mikutalk.js` | A1 | <code>handler.limit = true</code> (L27) |
| `plugins/tools-npmshield.js` | A1 | <code>handler.limit = true</code> (L81) |
| `plugins/tools-numbgen.js` | A0 | <code>handler.limit = false</code> (L90) |
| `plugins/tools-pastebin.js` | A1 | <code>handler.limit = true</code> (L24) |
| `plugins/tools-proxy.js` | A1 | <code>handler.limit = true</code> (L52) |
| `plugins/tools-readqr.js` | A1 | <code>handler.limit = true</code> (L57) |
| `plugins/tools-redirect.js` | A0 | <code>handler.limit = false</code> (L31) |
| `plugins/tools-removebg.js` | A1 | <code>handler.limit = true</code> (L46) |
| `plugins/tools-removevocal.js` | A1 | <code>handler.limit = true</code> (L104) |
| `plugins/tools-rvo.js` | A1 | <code>handler.limit = true</code> (L19) |
| `plugins/tools-s2c.js` | A0 | <code>handler.limit = false</code> (L76) |
| `plugins/tools-sharetext.js` | A1 | <code>handler.limit = true</code> (L28) |
| `plugins/tools-tembox.js` | A1 | <code>handler.limit = true</code> (L75) |
| `plugins/tools-tomp3.js` | A1 | <code>handler.limit = true</code> (L103) |
| `plugins/tools-unblur.js` | A1 | <code>handler.limit = true</code> (L37) |
| `plugins/tools-waifutagger.js` | A1 | <code>handler.limit = true</code> (L60) |
| `plugins/tools-whatmusic.js` | A1 | <code>handler.limit = true</code> (L63) |
| `plugins/tourl.js` | A0 | <code>handler.limit = false</code> (L91) |
| `plugins/tourl2.js` | A0 | <code>handler.limit = false</code> (L52) |
| `plugins/transcibe.js` | A1 | <code>handler.limit = true</code> (L47) |
| `plugins/tts-anime.js` | A1 | <code>handler.limit = true</code> (L109) |
| `plugins/tts-nahida.js` | A1 | <code>handler.limit = true</code> (L16) |
| `plugins/tts-ondoku.js` | A1 | <code>handler.limit = true</code> (L57) |
| `plugins/ttsba.js` | A1 | <code>handler.limit = true</code> (L105)<br><code>handler.premium = false</code> (L106) |
| `plugins/tweetmaker.js` | A0 | <code>handler.limit = false</code> (L59) |
| `plugins/uhdpaper.js` | A1 | <code>handler.limit = true</code> (L47) |
| `plugins/wallsearch.js` | A1 | <code>handler.limit = true</code> (L41) |
| `plugins/whatanime.js` | A1 | <code>handler.limit = true</code> (L125) |
| `plugins/xnxx.js` | AP | <code>handler.premium = true</code> (L31) |
| `plugins/yta.js` | A1 | <code>handler.limit = true</code> (L103) |
| `plugins/ytmp4.js` | A1 | <code>handler.limit = true</code> (L112) |
| `plugins/ytpost.js` | A1 | <code>handler.limit = true</code> (L36) |
| `plugins/yts.js` | A1 | <code>handler.limit = true</code> (L46) |
| `plugins/ytv.js` | A1 | <code>handler.limit = true</code> (L66) |
| `plugins/zeta.js` | A0 | <code>handler.premium = false</code> (L103) |

## 7. Batas scope, false positives, dan loadability

| File/pola | Keputusan |
|---|---|
| `plugins/rpg.js` | L4,98–113,1106–1132: state dungeon memakai ./user.json, bukan db.data.users; balance/reset dungeon tidak boleh dipindah ke user-service tanpa scope baru. |
| `plugins/survival.js` | L3,99–111,391–406 dan reset substate survival: ./survival_user.json, bukan lowdb users; tidak termasuk migrasi helper saat ini. |
| `plugins/game-ulartangga.js` | L177,205,272–279: resetSession permainan saja, bukan kuota user. |
| `plugins/rpg-ulartangga.js` | L179,207,274–281: resetSession permainan saja, bukan kuota user. |
| `plugins/owner-resetchat.js` | L2–5: delete chats[m.chat], bukan hapus/reset users/limit. |
| `plugins/owner-restart.js` | L8: process.send(reset) me-restart proses, bukan reset saldo. |
| `plugins/main-order.js` | L2–7,16,32,44: label paket/order premium, bukan grant/revoke entitlement. |
| `plugins/_autogpt.js` | L87: reset memory percakapan; akses lain pada namespace chats, bukan user limit. |
| `plugins/stalk-ff.js` | L61,99,148: booyahPassPremium adalah data game eksternal, bukan entitlement bot. |
| `plugins/tools-antitagsw.js` | L47–57: data.count[user] berada di chats[m.chat].antitagsw, bukan db.data.users; counter per-user pada state chat tidak dicampur inventaris akun pengguna. |
| `plugins/sticker-fstik.js:150–175,228,238,322` | options.limit adalah pagination API sticker, bukan saldo. Tetap AP hanya karena metadata premium=true pada L322. |
| `plugins/spamtag.js:21,24–26` | Kata limit adalah batas loop, tetapi user.premium adalah entitlement bot; masuk B-read, tidak dibuang sebagai false positive murni. |
| `plugins/rpg-racing.js:78–87`, `plugins/rpg-tower.js:31–32` | Reset substate sendiri, bukan reset harian/seluruh limit. Masuk B karena akses users nyata. |
| `plugins/ai-hutao.js:117,128` | SyntaxError Unexpected token; metadata limit=true L128 dihitung dari source manual, bukan parser berhasil/import. A-Q. |
| `plugins/downloader-all.js:8–9` | Dua const res dalam scope sama; SyntaxError Identifier res already declared. Di luar sasaran limit, tetapi blocker loadability tetap dicatat. |

## 8. Usulan batch kecil sesudah persetujuan, bukan eksekusi 4A

| Batch | File/scope | Gerbang sebelum mengedit |
|---|---|---|
| Baca identitas/UI | main-limit, rpg-profile, xp-profile (3 file); lalu inventory/menu/ranking secara terpisah | Gunakan userJid untuk sender, resolusi terverifikasi untuk target; samakan getEntitlement. Tentukan perilaku getUser yang dapat membuat akun pada lookup/ranking. API snapshot massal masih gap. |
| Hook reward terkecil | game-susunkata_ans (1), lalu levelup/mirror/quest masing-masing | Tambahkan/desain API atomic multi-field+penanda terlebih dahulu bila dibutuhkan; addLimit hanya kredit, bukan replay protection. PN/LID hook memakai m.userJid. |
| Claim/cooldown | rpg-claim dan rpg-freelimit terpisah; _claim-limit, claimredeem, reedem dan airdrop masing-masing | Pertahankan ejaan field/cooldown; uji dua request, write gagal, reward tidak ganda, pesan sukses setelah commit. Shared lastclaim dan kode repeatable adalah kebijakan, bukan rename bebas. |
| Inisialisasi & reward non-limit B | 2–3 plugin serupa per batch, bukan seluruh RPG | Helper patch/transaksi field perlu disetujui; getUser adalah clone, jangan ganti referensi langsung tanpa menyediakan writer. Unknown fields dan data lama tetap utuh. |
| Owner top-up/adjustment/premium/delete | Masing-masing 1 plugin C per review | API/setter, input safe integer, target valid, policy default/grant/revoke/delete. Pastikan refund tidak menghidupkan kembali akun. |
| Shop & transfer | rpg-buy dan rpg-shop satu pasangan review; rpg-transfer sendiri | Satu commit untuk kedua field/akun; failure injection penerima hilang, saldo string/corrupt/overflow. Jangan menggunakan billing unlimited untuk transfer/penjualan. Harga dan arbitrase perlu keputusan terpisah. |
| Event/multipemain/background | Satu state machine per batch C; callback tertunda B ditinjau sendiri | Finalisasi tepat satu kali, peserta terverifikasi, seluruh work di-await atau lifecycle eksplisit. Lease pesan saja tidak melindungi detached timer. |
| Reset manual terakhir | resetlimit saja | Putuskan 25 vs50, skip premium/owner, marker dan set vs top-up; rute due reset di luar lease, bukan panggil langsung resetLimits dari handler. Uji no-op/due/reset failure/flush/retry tanpa DB produksi. |
| A dan pengecualian source | Tidak dimigrasikan | Syntax/dependency/loadability adalah pekerjaan terpisah dengan persetujuan, bukan alasan mengedit pada 4A. |

Untuk tiap batch implementasi nanti: snapshot/diff awal, uji sumber aktual secara offline dengan fixture PN/LID, numeric string/corrupt/overflow, persistence failure dan inverse delta, interleaving reward, deleted-user refund, due/no-op reset, premium expiry serta sukses/no-op/error. Pisahkan biaya metadata dari transaksi bisnis. Jangan klaim exactly-once lintas restart atau transaksi multiproses; helper ini tidak menyediakan jurnal durabel.

## 9. Manifest lengkap — 686 path, satu baris per file

Manifest ini menjadi daftar hitung kanonis, termasuk plugin tanpa match relevan. Flag **W**=mutasi user AST, **R**=akses user AST, **I**=pendamping identitas, **M**=metadata limit/premium, **Q**=syntax error. Untuk detail lokasi seluruh mutasi user gunakan §5.1; untuk pola C lintas namespace/root/filesystem gunakan §4. Kolom metadata pada B/C menjaga deklarasi biaya tidak terlewat.

| No. | File | Kategori | Flag | Metadata/lokasi pokok |
|---:|---|---|---|---|
| 1 | `plugins/@verify.js` | B-WRITE | WR | users L3 |
| 2 | `plugins/Downloader-YTDLEXEC.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 3 | `plugins/Group-Mute.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 4 | `plugins/Group-Promote.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 5 | `plugins/Tools-mp4tomp3.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 6 | `plugins/_alert.js` | B-WRITE | WR | users L10–11, 15 |
| 7 | `plugins/_allfake.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 8 | `plugins/_antierror.js` | C-RECOVERY | WR | users L11 |
| 9 | `plugins/_antilink.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 10 | `plugins/_antitag.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 11 | `plugins/_antitoxic.js` | C-MODERATION-HOOK | WR | users L6 |
| 12 | `plugins/_autogpt.js` | OUT | — | scope berbeda |
| 13 | `plugins/_claim-limit.js` | B-WRITE | WR | users L6 |
| 14 | `plugins/_cmdWithMedia.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 15 | `plugins/_didyumen.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 16 | `plugins/_expired.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 17 | `plugins/_getpp.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 18 | `plugins/_memfess-ans.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 19 | `plugins/_premium.js` | C-ENTITLEMENT | WR | users L4 |
| 20 | `plugins/_role.js` | B-WRITE | WR | users L6 |
| 21 | `plugins/afk-_afk.js` | B-WRITE | WR | users L3, 14 |
| 22 | `plugins/afk-afk.js` | B-WRITE | WR | users L2 |
| 23 | `plugins/ai-Neku.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 24 | `plugins/ai-bard.js` | A1 | M | handler.limit=true L30 |
| 25 | `plugins/ai-blackbox.js` | A1 | M | handler.limit=true L85 |
| 26 | `plugins/ai-bocchi.js` | A1 | M | handler.limit=true L124 |
| 27 | `plugins/ai-claila.js` | A1 | M | handler.limit=true L52 |
| 28 | `plugins/ai-dolphin.js` | A1 | M | handler.limit=true L20 |
| 29 | `plugins/ai-edithair.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 30 | `plugins/ai-editimage.js` | A1 | M | handler.limit=true L96 |
| 31 | `plugins/ai-elaina.js` | A1 | M | handler.limit=true L121 |
| 32 | `plugins/ai-epsilon.js` | A1 | M | handler.limit=true L31 |
| 33 | `plugins/ai-felo.js` | A1 | M | handler.limit=true L29 |
| 34 | `plugins/ai-flux.js` | A1 | M | handler.limit=true L60 |
| 35 | `plugins/ai-gita.js` | A1 | M | handler.limit=true L22 |
| 36 | `plugins/ai-gptprompt.js` | A1 | M | handler.limit=true L35 |
| 37 | `plugins/ai-hoshino.js` | A1 | M | handler.limit=true L129 |
| 38 | `plugins/ai-hutao.js` | A-Q | MQ | handler.limit=true L128; syntax L117 |
| 39 | `plugins/ai-hyper.js` | AP | M | handler.premium=true L30; handler.limit=false L31 |
| 40 | `plugins/ai-jeeves.js` | A1 | M | handler.limit=true L22 |
| 41 | `plugins/ai-kimi.js` | A1 | M | handler.limit=true L17 |
| 42 | `plugins/ai-kita.js` | A1 | M | handler.limit=true L119 |
| 43 | `plugins/ai-kurumi.js` | A1 | M | handler.limit=true L37 |
| 44 | `plugins/ai-muslimai.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 45 | `plugins/ai-nanobana.js` | A1 | M | handler.limit=true L55 |
| 46 | `plugins/ai-nijika.js` | A1 | M | handler.limit=true L123 |
| 47 | `plugins/ai-openai.js` | A1 | M | handler.limit=true L57 |
| 48 | `plugins/ai-perplexity.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 49 | `plugins/ai-powerbrain.js` | A1 | M | handler.limit=true L26 |
| 50 | `plugins/ai-public.js` | A1 | M | handler.limit=true L26 |
| 51 | `plugins/ai-quilbot.js` | A1 | M | handler.limit=true L26 |
| 52 | `plugins/ai-realtime.js` | A1 | M | handler.limit=true L30 |
| 53 | `plugins/ai-ryo.js` | A1 | M | handler.limit=true L125 |
| 54 | `plugins/ai-text2img.js` | A1 | M | handler.limit=true L28 |
| 55 | `plugins/ai-veo.js` | A1 | M | handler.limit=true L129 |
| 56 | `plugins/ai-waguri.js` | A1 | M | handler.limit=true L121 |
| 57 | `plugins/ai.js` | A1 | M | handler.limit=true L85 |
| 58 | `plugins/ai2.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 59 | `plugins/anilist.js` | A0 | M | handler.limit=false L274 |
| 60 | `plugins/anime-bluearchive.js` | A1 | M | handler.limit=true L34 |
| 61 | `plugins/anime-eba.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 62 | `plugins/anime-fanart.js` | A0 | M | handler.limit=false L18; handler.premium=false L19 |
| 63 | `plugins/anime-ikiru.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 64 | `plugins/anime-imagesearch.js` | A0 | M | handler.limit=false L52 |
| 65 | `plugins/anime-info.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 66 | `plugins/anime-komikindo.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 67 | `plugins/anime-loli.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 68 | `plugins/anime-mobinime.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 69 | `plugins/anime-random.js` | A1 | M | handler.limit=true L354 |
| 70 | `plugins/anime-waifu3.js` | A1 | M | handler.limit=true L22 |
| 71 | `plugins/animequotes.js` | A0 | M | handler.limit=false L56 |
| 72 | `plugins/anyabrat.js` | A1 | M | handler.limit=true L42 |
| 73 | `plugins/artinama.js` | A1 | M | handler.limit=true L25 |
| 74 | `plugins/asmaulhusna.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 75 | `plugins/audio-effect.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 76 | `plugins/autosolat.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 77 | `plugins/ayat-kursi.js` | A1 | M | handler.limit=true L21 |
| 78 | `plugins/backup.js` | C-EXPORT-SCHEDULER | — | EXPORT-SCHEDULER |
| 79 | `plugins/brat.js` | A1 | M | handler.limit=true L44 |
| 80 | `plugins/bratbutton.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 81 | `plugins/bratcolor.js` | A1 | M | hilman.limit=true L58 |
| 82 | `plugins/brathd.js` | A1 | M | handler.limit=true L40 |
| 83 | `plugins/bratvid.js` | A1 | M | handler.limit=true L36 |
| 84 | `plugins/ccgen.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 85 | `plugins/cek-warn.js` | B-READ | R | users L5 |
| 86 | `plugins/cekhodam.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 87 | `plugins/cekid.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 88 | `plugins/cekkontol.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 89 | `plugins/cekqr.js` | A1 | M | handler.limit=true L50 |
| 90 | `plugins/claimredeem.js` | B-WRITE | WR | users L2 |
| 91 | `plugins/copilot.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 92 | `plugins/creator.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 93 | `plugins/doa.js` | A1 | M | handler.limit=true L30 |
| 94 | `plugins/donasi.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 95 | `plugins/download-Xhs.js` | A1 | M | handler.limit=true L75 |
| 96 | `plugins/download-yt5so.js` | A1 | M | handler.limit=true L74 |
| 97 | `plugins/downloader-YTDLMP3.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 98 | `plugins/downloader-aio.js` | A1 | M | handler.limit=true L34 |
| 99 | `plugins/downloader-aio2.js` | A1 | M | handler.limit=true L38 |
| 100 | `plugins/downloader-all.js` | OUT | Q | syntax L9 |
| 101 | `plugins/downloader-blibili.js` | A1 | M | handler.limit=true L129 |
| 102 | `plugins/downloader-capcut.js` | A0 | M | handler.limit=false L53 |
| 103 | `plugins/downloader-douyin.js` | A1 | M | handler.limit=true L59 |
| 104 | `plugins/downloader-facebook.js` | A1 | M | handler.limit=true L85 |
| 105 | `plugins/downloader-gdrive.js` | A1 | M | handler.limit=true L32 |
| 106 | `plugins/downloader-gitclone.js` | A1 | M | handler.limit=true L16 |
| 107 | `plugins/downloader-googledrive.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 108 | `plugins/downloader-ig.js` | A1 | M | handler.limit=true L57 |
| 109 | `plugins/downloader-igaudio.js` | A1 | M | handler.limit=true L69 |
| 110 | `plugins/downloader-igstory.js` | A1 | M | handler.limit=true L58 |
| 111 | `plugins/downloader-instatiktok.js` | A1 | M | handler.limit=true L74 |
| 112 | `plugins/downloader-mediafire.js` | A1 | M | handler.limit=true L50 |
| 113 | `plugins/downloader-play.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 114 | `plugins/downloader-play2.js` | A1 | M | handler.limit=true L39 |
| 115 | `plugins/downloader-sfile.js` | A1 | M | handler.limit=true L21 |
| 116 | `plugins/downloader-soundcloud.js` | A1 | M | handler.limit=true L41 |
| 117 | `plugins/downloader-spotify.js` | A1 | M | handler.limit=true L40 |
| 118 | `plugins/downloader-spotify2.js` | A0 | M | handler.limit=false L51 |
| 119 | `plugins/downloader-threads.js` | A1 | M | handler.limit=true L66 |
| 120 | `plugins/downloader-tiktok.js` | A1 | M | handler.limit=true L137 |
| 121 | `plugins/downloader-ttmusic.js` | A1 | M | handler.limit=true L70 |
| 122 | `plugins/downloader-twitter.js` | A1 | M | handler.limit=true L90 |
| 123 | `plugins/downloader-videy.js` | AP | M | handler.premium=true L29 |
| 124 | `plugins/emojigif.js` | A1 | M | handler.limit=true L32 |
| 125 | `plugins/enable.js` | B-WRITE | WR | users L4 |
| 126 | `plugins/exp-ceksn.js` | B-READ | I | identitas L5 |
| 127 | `plugins/exp-unreg.js` | B-WRITE | WR | users L15 |
| 128 | `plugins/expired-cek.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 129 | `plugins/expired-del.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 130 | `plugins/expired-set.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 131 | `plugins/flac.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 132 | `plugins/fontsearch.js` | A1 | M | handler.limit=true L31 |
| 133 | `plugins/fun-alay.js` | A1 | M | handler.limit=true L21 |
| 134 | `plugins/fun-angka.js` | B-WRITE | WR | users L19 |
| 135 | `plugins/fun-apakah.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 136 | `plugins/fun-benarkah.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 137 | `plugins/fun-bisakah.js` | A0 | M | handler.premium=false L12 |
| 138 | `plugins/fun-cekcantik.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 139 | `plugins/fun-cekmemek.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 140 | `plugins/fun-cektt.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 141 | `plugins/fun-dimanakah.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 142 | `plugins/fun-jadian.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 143 | `plugins/fun-kapankah.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 144 | `plugins/fun-kematian.js` | A0 | M | handler.limit=false L33 |
| 145 | `plugins/fun-kerangajaib.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 146 | `plugins/fun-mimpi.js` | A1 | M | handler.limit=1 L193 |
| 147 | `plugins/fun-ramalan.js` | A0 | M | handler.limit=false L24 |
| 148 | `plugins/fun-seberapagila.js` | A0 | M | handler.limit=false L26 |
| 149 | `plugins/fun-simi.js` | A1 | M | handler.limit=true L63 |
| 150 | `plugins/fun-sipaling2.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 151 | `plugins/fun-suratcinta.js` | A0 | M | handler.limit=false L40 |
| 152 | `plugins/fun-tebakumur.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 153 | `plugins/fun-top.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 154 | `plugins/funcek.js` | A1 | M | handler.limit=true L127 |
| 155 | `plugins/game-asahotak-ans.js` | B-WRITE | WR | users L20 |
| 156 | `plugins/game-asahotak-hint.js` | A1 | M | handler.limit=true L9 |
| 157 | `plugins/game-blackjack.js` | B-WRITE | WR | users L284 |
| 158 | `plugins/game-bom-ans.js` | B-WRITE | WR | users L13 |
| 159 | `plugins/game-bom.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 160 | `plugins/game-caklontong.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 161 | `plugins/game-caklontong_ans.js` | B-WRITE | WR | users L13 |
| 162 | `plugins/game-caklontong_hint.js` | A1 | M | handler.limit=true L12 |
| 163 | `plugins/game-cerdascermat.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 164 | `plugins/game-family100.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 165 | `plugins/game-family100_ans.js` | B-WRITE | WR | users L20 |
| 166 | `plugins/game-genshinprofile.js` | A0 | M | handler.limit=false L51 |
| 167 | `plugins/game-kuis.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 168 | `plugins/game-lengkapikalimat-ans.js` | B-WRITE | WR | users L20 |
| 169 | `plugins/game-lengkapikalimat.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 170 | `plugins/game-maths.js` | A0 | M | handler.limit=false L82 |
| 171 | `plugins/game-perangsarung.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 172 | `plugins/game-siapakahaku.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 173 | `plugins/game-siapakahaku_hint.js` | A1 | M | handler.limit=true L12 |
| 174 | `plugins/game-susunkata.js` | A1 | M | handler.limit=true L35 |
| 175 | `plugins/game-susunkata_ans.js` | B-WRITE | WR | users L12–13 |
| 176 | `plugins/game-tebakaml_hint.js` | A1 | M | handler.limit=true L11 |
| 177 | `plugins/game-tebakan-ans.js` | B-WRITE | WR | users L20 |
| 178 | `plugins/game-tebakan-hint.js` | A1 | M | handler.limit=true L9 |
| 179 | `plugins/game-tebakan.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 180 | `plugins/game-tebakanime.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 181 | `plugins/game-tebakanime_ans.js` | B-WRITE | WR | users L23 |
| 182 | `plugins/game-tebakanime_hint.js` | A1 | M | handler.limit=true L11 |
| 183 | `plugins/game-tebakbendera.js` | A0 | M | handler.limit=false L97 |
| 184 | `plugins/game-tebakbola.js` | A0 | M | handler.limit=false L89 |
| 185 | `plugins/game-tebakff.js` | A0 | M | handler.limit=false L89 |
| 186 | `plugins/game-tebakgambar-ans.js` | B-WRITE | WR | users L20 |
| 187 | `plugins/game-tebakgambar-hint.js` | A1 | M | handler.limit=true L9 |
| 188 | `plugins/game-tebakgambar.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 189 | `plugins/game-tebakgame.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 190 | `plugins/game-tebakgame_hint.js` | A1 | M | handler.limit=true L9 |
| 191 | `plugins/game-tebakjkt.js` | A0 | M | handler.limit=false L102 |
| 192 | `plugins/game-tebakkartun.js` | A0 | M | handler.limit=false L99 |
| 193 | `plugins/game-tebakkimia.js` | A0 | M | handler.limit=false L86 |
| 194 | `plugins/game-tebaklagu.js` | A0 | M | handler.limit=false L120 |
| 195 | `plugins/game-tebaklirik.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 196 | `plugins/game-tebaklirik_ans.js` | B-WRITE | WR | users L19 |
| 197 | `plugins/game-tebaklirik_hint.js` | A1 | M | handler.limit=true L9 |
| 198 | `plugins/game-tebaklogo.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 199 | `plugins/game-tebaklogo_hint.js` | A1 | M | handler.limit=true L9 |
| 200 | `plugins/game-tebakmakanan-ans.js` | B-WRITE | WR | users L40 |
| 201 | `plugins/game-tebakmakanan-hint.js` | A1 | M | handler.limit=true L9 |
| 202 | `plugins/game-tebakmakanan.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 203 | `plugins/game-tebaksurah.js` | A0 | M | handler.limit=false L121 |
| 204 | `plugins/game-tebaktebakan.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 205 | `plugins/game-tebaktebakan_ans.js` | B-WRITE | WR | users L20 |
| 206 | `plugins/game-tebaktebakan_hint.js` | A1 | M | handler.limit=true L9 |
| 207 | `plugins/game-tictactoe-ans.js` | C-WINNER-SETTLEMENT | WR | users L28, 60 |
| 208 | `plugins/game-tictactoe.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 209 | `plugins/game-togel.js` | B-WRITE | WRM | handler.limit=false L75; users L14, 19–20, 25, 28, 48, 61, 64–65, 67 |
| 210 | `plugins/game-truthordare.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 211 | `plugins/game-ulartangga.js` | OUT | — | scope berbeda |
| 212 | `plugins/game-uno.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 213 | `plugins/game-war-attack.js` | C-MULTIUSER | WR | users L42, 49, 75, 82, 151, 154, 193, 196, 250, 257, 308, 315 |
| 214 | `plugins/game-war.js` | C-MULTIUSER-READ | R | users L42, 47–48, 76, 79–80, 92, 95–96 |
| 215 | `plugins/games-_tictactoe.js` | C-MULTIUSER | WR | users L72, 83–84, 86 |
| 216 | `plugins/games-tictactoe.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 217 | `plugins/gemtts.js` | A0 | M | handler.limit=false L153 |
| 218 | `plugins/getcode.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 219 | `plugins/giftsticker.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 220 | `plugins/group-add.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 221 | `plugins/group-cekasalmember.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 222 | `plugins/group-delete.js` | A0 | M | handler.limit=false L17 |
| 223 | `plugins/group-demote.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 224 | `plugins/group-hidetag.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 225 | `plugins/group-info.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 226 | `plugins/group-kick.js` | A0 | M | handler.premium=false L55 |
| 227 | `plugins/group-link.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 228 | `plugins/group-opentime.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 229 | `plugins/group-polling.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 230 | `plugins/group-setbye.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 231 | `plugins/group-setppgc.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 232 | `plugins/group-settings.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 233 | `plugins/group-setwelcome.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 234 | `plugins/group-sider.js` | B-READ | R | users L21–22, 26–27, 35 |
| 235 | `plugins/group-tagall.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 236 | `plugins/group-tagsw.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 237 | `plugins/group-totalpesan.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 238 | `plugins/group-tutupjam-bukajam.js` | B-WRITE | WR | users L45 |
| 239 | `plugins/hilman.js` | B-WRITE | WR | users L10, 16 |
| 240 | `plugins/image-wallpaper.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 241 | `plugins/imgprompt.js` | A1 | M | handler.limit=true L38 |
| 242 | `plugins/info-bmkggempa.js` | A0 | M | handler.limit=false L41 |
| 243 | `plugins/info-callingcode.js` | A1 | M | handler.limit=true L37 |
| 244 | `plugins/info-dash.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 245 | `plugins/info-grouplist.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 246 | `plugins/info-laporown.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 247 | `plugins/info-liburnasional.js` | A0 | M | handler.limit=false L52 |
| 248 | `plugins/info-listheroml.js` | A0 | M | handler.limit=false L134 |
| 249 | `plugins/info-market.js` | A1 | M | handler.limit=true L72 |
| 250 | `plugins/info-runtime.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 251 | `plugins/info-script.js` | A0 | M | handler.limit=false L35 |
| 252 | `plugins/info-toplimit.js` | B-READ | RM | handler.limit=false L21; users L2 |
| 253 | `plugins/info-totalfitur.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 254 | `plugins/info-tutorialbot.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 255 | `plugins/infogempa.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 256 | `plugins/internet-Tafsir.js` | A0 | M | handler.limit=false L49 |
| 257 | `plugins/internet-alkitab.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 258 | `plugins/internet-berita.js` | A1 | M | handler.limit=true L55 |
| 259 | `plugins/internet-cuaca.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 260 | `plugins/internet-dafont.js` | A1 | M | handler.limit=true L57 |
| 261 | `plugins/internet-fetch.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 262 | `plugins/internet-gimg.js` | A1 | M | handler.limit=true L24 |
| 263 | `plugins/internet-github-trend.js` | A0 | M | handler.limit=false L58 |
| 264 | `plugins/internet-google-img.js` | A0 | M | handler.limit=false L40 |
| 265 | `plugins/internet-groupsearch.js` | AP | M | handler.premium=true L49 |
| 266 | `plugins/internet-infoloker.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 267 | `plugins/internet-kbbi.js` | A1 | M | handler.limit=true L28 |
| 268 | `plugins/internet-kompas.js` | A1 | M | handler.limit=true L28 |
| 269 | `plugins/internet-mangga-pop.js` | A0 | M | handler.limit=false L78 |
| 270 | `plugins/internet-misteri.js` | A0 | M | handler.limit=false L50 |
| 271 | `plugins/internet-mltour.js` | A0 | M | handler.limit=false L137 |
| 272 | `plugins/internet-pinterest.js` | A1 | M | handler.limit=true L99 |
| 273 | `plugins/internet-pinterest2.js` | A1 | M | handler.limit=1 L141 |
| 274 | `plugins/internet-pinvideo.js` | A1 | M | handler.limit=true L111 |
| 275 | `plugins/internet-pixiv.js` | A1 | M | handler.limit=true L50 |
| 276 | `plugins/internet-playstore.js` | A0 | M | handler.limit=false L67 |
| 277 | `plugins/internet-roblox.js` | A0 | M | handler.limit=false L118 |
| 278 | `plugins/internet-surah.js` | A0 | M | handler.limit=false L110 |
| 279 | `plugins/internet-telegramch.js` | A1 | M | handler.limit=true L88 |
| 280 | `plugins/internet-wordltime.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 281 | `plugins/intro.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 282 | `plugins/islam-kisahnabi.js` | A1 | M | handler.limit=true L25 |
| 283 | `plugins/islam-murotal.js` | A0 | M | handler.premium=false L56 |
| 284 | `plugins/jadwalsholat.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 285 | `plugins/komik.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 286 | `plugins/komiku.js` | A1 | M | handler.limit=true L143 |
| 287 | `plugins/ktpmaker.js` | A1 | M | handler.limit=true L57 |
| 288 | `plugins/lahelu.js` | A1 | M | handler.limit=true L38 |
| 289 | `plugins/levelup.js` | B-WRITE | WR | users L14 |
| 290 | `plugins/lirik.js` | A0 | M | handler.limit=false L43 |
| 291 | `plugins/main-daftar.js` | B-WRITE | WR | users L27, 29–30 |
| 292 | `plugins/main-limit.js` | B-READ | R | users L10 |
| 293 | `plugins/main-order.js` | OUT | — | scope berbeda |
| 294 | `plugins/maker-bratspongebob.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 295 | `plugins/maker-cewekbrat.js` | A1 | M | handler.limit=true L23 |
| 296 | `plugins/maker-codesnap.js` | A1 | M | handler.limit=true L21 |
| 297 | `plugins/maker-fakediscoard.js` | A1 | M | handler.limit=true L74 |
| 298 | `plugins/maker-fakeml.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 299 | `plugins/maker-fakestory.js` | A1 | M | handler.limit=true L42 |
| 300 | `plugins/maker-faketiktok.js` | A1 | M | handler.limit=true L53 |
| 301 | `plugins/maker-faketweet.js` | A1 | M | handler.limit=true L38 |
| 302 | `plugins/maker-fakexnxx.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 303 | `plugins/maker-hitamkan.js` | A1 | M | handler.limit=true L78 |
| 304 | `plugins/maker-ipqc.js` | A1 | M | handler.limit=true L21 |
| 305 | `plugins/maker-mpls.js` | A1 | M | handler.limit=true L35 |
| 306 | `plugins/maker-ngl.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 307 | `plugins/maker-pixelglitch.js` | A0 | M | handler.premium=false L30; handler.limit=false L31 |
| 308 | `plugins/maker-pornhublogo.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 309 | `plugins/maker-sdmtinggi.js` | A1 | M | handler.limit=true L41 |
| 310 | `plugins/maker-sertifikatcinta.js` | A0 | M | handler.limit=false L64 |
| 311 | `plugins/maker-sertifikatlemot.js` | A0 | M | handler.limit=false L60 |
| 312 | `plugins/maker-sertifitolol.js` | A1 | M | handler.limit=true L27 |
| 313 | `plugins/maker-textlogo.js` | A1 | M | handler.limit=true L54 |
| 314 | `plugins/maker-toblonde.js` | A1 | M | handler.limit=true L78 |
| 315 | `plugins/maker-tweet.js` | A0 | M | handler.limit=false L57 |
| 316 | `plugins/maker-wanted.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 317 | `plugins/maker-ytcomment.js` | A1 | M | handler.limit=true L36 |
| 318 | `plugins/memfess.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 319 | `plugins/menu.js` | B-READ | R | users L29 |
| 320 | `plugins/moveon.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 321 | `plugins/msgch.js` | AP | M | handler.premium=true L34 |
| 322 | `plugins/novel-royalroad.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 323 | `plugins/nsfw-anu.js` | AP | M | handler.premium=true L57 |
| 324 | `plugins/nsfw-nhentai.js` | AP | M | handler.limit=false L53; handler.premium=true L54 |
| 325 | `plugins/nsfw-nhentaidl.js` | B-READ | RM | handler.premium=true L34; users L13 |
| 326 | `plugins/nsfw-paptt.js` | AP | M | handler.premium=true L15 |
| 327 | `plugins/nsfw-random.js` | AP | M | handler.premium=true L24 |
| 328 | `plugins/nsfw-rule34.js` | AP | M | handler.premium=true L31; handler.limit=false L32 |
| 329 | `plugins/nsfw-videobkp.js` | AP | M | handler.premium=true L50 |
| 330 | `plugins/nsfw-waifu.js` | AP | M | handler.premium=true L20 |
| 331 | `plugins/nsfw-wecchi.js` | AP | M | handler.premium=true L31; handler.limit=false L32 |
| 332 | `plugins/nsfw-wfauzuri.js` | AP | M | handler.premium=true L31; handler.limit=false L32 |
| 333 | `plugins/nsfw-whentai.js` | A1 | M | handler.premium=true L27; handler.limit=true L28 |
| 334 | `plugins/nsfw-wmaid.js` | AP | M | handler.premium=true L27; handler.limit=false L28 |
| 335 | `plugins/nsfw-wmilf.js` | AP | M | handler.premium=true L31; handler.limit=false L32 |
| 336 | `plugins/nsfw-wneko.js` | A1 | M | handler.premium=true L31; handler.limit=true L32 |
| 337 | `plugins/nsfw-woppai.js` | A1 | M | handler.premium=true L27; handler.limit=true L28 |
| 338 | `plugins/nsfw-woral.js` | A1 | M | handler.premium=true L26; handler.limit=true L27 |
| 339 | `plugins/nsfw.js` | A1 | M | handler.limit=true L70; handler.premium=true L71 |
| 340 | `plugins/nsfw2.js` | B-READ | RM | handler.premium=true L27; handler.limit=false L28; users L10 |
| 341 | `plugins/nsfwstiker.js` | A1 | M | handler.limit=true L86; handler.premium=true L87 |
| 342 | `plugins/nulis.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 343 | `plugins/owner-add.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 344 | `plugins/owner-addlimit.js` | C-OWNER-LIMIT | WR | users L4, 19–20 |
| 345 | `plugins/owner-addowner.js` | C-ENTITLEMENT-POLICY | — | ENTITLEMENT-POLICY |
| 346 | `plugins/owner-addprem.js` | C-OWNER-PREMIUM | WR | users L18–19, 30 |
| 347 | `plugins/owner-autotyping.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 348 | `plugins/owner-balas.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 349 | `plugins/owner-balas_img.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 350 | `plugins/owner-banchat.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 351 | `plugins/owner-banuser.js` | C-ADMIN-USER | WR | users L8, 10–12 |
| 352 | `plugins/owner-broadcast.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 353 | `plugins/owner-broadcastgc.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 354 | `plugins/owner-cekeror.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 355 | `plugins/owner-cheat.js` | C-OWNER-SET | WR | users L2, 4–14, 16, 18, 20 |
| 356 | `plugins/owner-clearchat.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 357 | `plugins/owner-clearsession.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 358 | `plugins/owner-delplugin.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 359 | `plugins/owner-deluser.js` | C-DELETE | WR | users L28 |
| 360 | `plugins/owner-exec.js` | C-DYNAMIC-BYPASS | — | DYNAMIC-BYPASS |
| 361 | `plugins/owner-exec2.js` | C-DYNAMIC-BYPASS | — | DYNAMIC-BYPASS |
| 362 | `plugins/owner-getdb.js` | C-EXPORT | — | EXPORT |
| 363 | `plugins/owner-gp.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 364 | `plugins/owner-join.js` | B-READ | RM | handler.premium=true L47; users L25 |
| 365 | `plugins/owner-kick.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 366 | `plugins/owner-kickall.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 367 | `plugins/owner-kudetagc.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 368 | `plugins/owner-leavegc.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 369 | `plugins/owner-listgc.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 370 | `plugins/owner-listown.js` | C-BULK-READ | R | users L16–17, 19–22, 35 |
| 371 | `plugins/owner-listpc.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 372 | `plugins/owner-listplugin.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 373 | `plugins/owner-listprem.js` | C-BULK-READ | R | users L2, 18, 21–22 |
| 374 | `plugins/owner-listsw.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 375 | `plugins/owner-pinchat.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 376 | `plugins/owner-promote.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 377 | `plugins/owner-pushkontak.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 378 | `plugins/owner-resetchat.js` | OUT | — | scope berbeda |
| 379 | `plugins/owner-restart.js` | OUT | — | scope berbeda |
| 380 | `plugins/owner-rf.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 381 | `plugins/owner-rm.js` | C-FILE-BYPASS | — | FILE-BYPASS |
| 382 | `plugins/owner-sesi.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 383 | `plugins/owner-setbio.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 384 | `plugins/owner-setppbot.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 385 | `plugins/owner-sf.js` | C-FILE-BYPASS | — | FILE-BYPASS |
| 386 | `plugins/owner-simulate.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 387 | `plugins/owner-tagall.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 388 | `plugins/owner-unbanchat.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 389 | `plugins/owner-unbanuser.js` | C-ADMIN-USER | WR | users L12–15 |
| 390 | `plugins/owner-upchvn.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 391 | `plugins/owner.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 392 | `plugins/panel-cadmin.js` | AP | M | handler.premium=true L100 |
| 393 | `plugins/panel-cpanel.js` | AP | M | handler.premium=true L185 |
| 394 | `plugins/panel-deladmin.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 395 | `plugins/panel-delpanel.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 396 | `plugins/panel-listadmin.js` | AP | M | handler.premium=true L55 |
| 397 | `plugins/panel-listpanel.js` | AP | M | handler.premium=true L73 |
| 398 | `plugins/papayang.js` | A1 | M | handler.limit=true L20 |
| 399 | `plugins/pindl.js` | A1 | M | handler.limit=true L58 |
| 400 | `plugins/pindl2.js` | A1 | M | handler.limit=true L59 |
| 401 | `plugins/ping.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 402 | `plugins/playch.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 403 | `plugins/playncs.js` | A1 | M | handler.limit=true L195 |
| 404 | `plugins/qbz.js` | A1 | M | handler.limit=true L891 |
| 405 | `plugins/qc2.js` | A1 | M | handler.limit=true L108 |
| 406 | `plugins/quote-maker.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 407 | `plugins/quotes-bacot.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 408 | `plugins/quotes-bucin.js` | A1 | M | handler.limit=true L18 |
| 409 | `plugins/quotes-dare.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 410 | `plugins/quotes-islam.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 411 | `plugins/quotes-pantun.js` | A1 | M | handler.limit=true L41 |
| 412 | `plugins/quotes-pantun2.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 413 | `plugins/quotes-sadboy.js` | A0 | M | handler.limit=false L32 |
| 414 | `plugins/quotes-truth.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 415 | `plugins/random-asupan.js` | A0 | M | handler.premium=false L8 |
| 416 | `plugins/random-cecanchina.js` | A1 | M | handler.limit=true L16 |
| 417 | `plugins/random-cecanindo.js` | A1 | M | handler.limit=true L16 |
| 418 | `plugins/random-cecanjapan.js` | A1 | M | handler.limit=true L16 |
| 419 | `plugins/random-cecankorea.js` | A1 | M | handler.limit=true L16 |
| 420 | `plugins/random-cecanthailand.js` | A1 | M | handler.limit=true L14 |
| 421 | `plugins/random-cecanvietnam.js` | A1 | M | handler.limit=true L14 |
| 422 | `plugins/random-meme.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 423 | `plugins/random-memespongbob.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 424 | `plugins/random-papayang.js` | A1 | M | handler.limit=true L19 |
| 425 | `plugins/random-ppcp.js` | A1 | M | handler.limit=true L25 |
| 426 | `plugins/randomname.js` | A1 | M | handler.limit=true L114 |
| 427 | `plugins/reactch.js` | AP | M | handler.premium=true L21 |
| 428 | `plugins/renungan.js` | A1 | M | handler.premium=false L9; handler.limit=true L13 |
| 429 | `plugins/resetlimit.js` | C-RESET-MASSAL | WR | users L2 |
| 430 | `plugins/ringtone.js` | A1 | M | handler.limit=true L48 |
| 431 | `plugins/roboguru.js` | A1 | M | handler.limit=true L41 |
| 432 | `plugins/rpg-addexp.js` | C-OWNER-REWARD | WR | users L8 |
| 433 | `plugins/rpg-addmoney.js` | C-OWNER-REWARD | WR | users L8 |
| 434 | `plugins/rpg-adventure.js` | B-WRITE | WR | users L3, 6–12, 48–59 |
| 435 | `plugins/rpg-airdrop.js` | B-WRITE | WR | users L6 |
| 436 | `plugins/rpg-akuntt.js` | B-READ | R | users L3 |
| 437 | `plugins/rpg-akunyt.js` | B-READ | R | users L2, 4 |
| 438 | `plugins/rpg-atm.js` | B-WRITE | WR | users L3 |
| 439 | `plugins/rpg-bank-nabung.js` | B-WRITE | WR | users L3, 5, 10–12 |
| 440 | `plugins/rpg-bank.js` | B-WRITE | WR | users L6 |
| 441 | `plugins/rpg-bankcek.js` | B-READ | R | users L10 |
| 442 | `plugins/rpg-banktarik.js` | B-WRITE | WR | users L3 |
| 443 | `plugins/rpg-bansos.js` | B-WRITE | WR | users L2 |
| 444 | `plugins/rpg-berburu.js` | B-WRITE | WR | users L2 |
| 445 | `plugins/rpg-berdagang.js` | C-MULTIUSER | WR | users L6, 8–10 |
| 446 | `plugins/rpg-berkebun.js` | C-CROSS-NAMESPACE | WR | users L4 |
| 447 | `plugins/rpg-bossbattle.js` | B-WRITE | WR | users L10–11 |
| 448 | `plugins/rpg-bounty.js` | B-WRITE | WR | users L3 |
| 449 | `plugins/rpg-buah.js` | B-READ | R | users L2 |
| 450 | `plugins/rpg-buy.js` | C-EXCHANGE-LIMIT | WR | users L76 |
| 451 | `plugins/rpg-cafe.js` | B-WRITE | WRM | handler.limit=true L151; users L2 |
| 452 | `plugins/rpg-casino.js` | B-WRITE | WR | users L13, 16–17, 22, 25 |
| 453 | `plugins/rpg-ceklevel.js` | B-READ | R | users L4 |
| 454 | `plugins/rpg-claim.js` | B-WRITE | WR | users L4 |
| 455 | `plugins/rpg-collect.js` | B-WRITE | WR | users L3, 6–7 |
| 456 | `plugins/rpg-craft.js` | C-CROSS-NAMESPACE | WR | users L4 |
| 457 | `plugins/rpg-createakunyt.js` | B-WRITE | WR | users L2 |
| 458 | `plugins/rpg-creatett.js` | B-WRITE | WR | users L3 |
| 459 | `plugins/rpg-duel.js` | C-MULTIUSER | WR | users L12, 25–26, 52 |
| 460 | `plugins/rpg-dungeon.js` | C-MULTIUSER | WR | users L5, 87, 109–126, 128–131, 202–205, 231–233 |
| 461 | `plugins/rpg-event.js` | C-EVENT-LIMIT | WR | users L62, 109, 117 |
| 462 | `plugins/rpg-ewe.js` | B-WRITE | WRM | handler.premium=true L43; handler.limit=false L44; users L2–5 |
| 463 | `plugins/rpg-ewepaksa.js` | B-WRITE | WRM | handler.limit=false L81; handler.premium=true L82; users L4, 6, 9 |
| 464 | `plugins/rpg-fightnaga.js` | B-WRITE | WRM | handler.limit=true L59; users L3, 12, 18, 29–30, 42–44, 47–49 |
| 465 | `plugins/rpg-freelimit.js` | B-WRITE | WR | users L2 |
| 466 | `plugins/rpg-gajian.js` | B-WRITE | WR | users L2, 7–9, 11 |
| 467 | `plugins/rpg-grab.js` | B-WRITE | WR | users L5 |
| 468 | `plugins/rpg-heal.js` | B-WRITE | WR | users L2 |
| 469 | `plugins/rpg-hero.js` | B-WRITE | WR | users L2, 8 |
| 470 | `plugins/rpg-hitman.js` | B-WRITE | WRM | handler.limit=true L46; users L2 |
| 471 | `plugins/rpg-hunt.js` | B-WRITE | WR | users L44, 56 |
| 472 | `plugins/rpg-huntzone.js` | B-WRITE | WR | users L5–6 |
| 473 | `plugins/rpg-inventory.js` | B-READ | RM | handler.limit=false L60; users L2 |
| 474 | `plugins/rpg-jual.js` | B-WRITE | WRM | handler.limit=true L46; users L2 |
| 475 | `plugins/rpg-judibola.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 476 | `plugins/rpg-kandang.js` | B-WRITE | WR | users L2 |
| 477 | `plugins/rpg-karung.js` | B-WRITE | WR | users L2 |
| 478 | `plugins/rpg-kerja.js` | B-WRITE | WR | users L2 |
| 479 | `plugins/rpg-koboy.js` | C-RECORD-LIFECYCLE | WR | users L8, 49, 54 |
| 480 | `plugins/rpg-koin.js` | B-WRITE | WR | users L15 |
| 481 | `plugins/rpg-leaderboard.js` | B-READ | R | users L28 |
| 482 | `plugins/rpg-livett.js` | B-WRITE | WR | users L3 |
| 483 | `plugins/rpg-maling.js` | B-WRITE | WR | users L4 |
| 484 | `plugins/rpg-mancing.js` | B-WRITE | WR | users L2, 6 |
| 485 | `plugins/rpg-marketplace.js` | B-WRITE | WR | users L6–7 |
| 486 | `plugins/rpg-masak.js` | B-WRITE | WR | users L9 |
| 487 | `plugins/rpg-membunuh.js` | C-MULTIUSER | WR | users L11, 18, 26, 28, 31, 33–39 |
| 488 | `plugins/rpg-merampok.js` | C-MULTIUSER | WR | users L10, 18, 27, 30, 32–36 |
| 489 | `plugins/rpg-minecraftbattle.js` | C-ROOT-INIT | WR | users L10, 20–21 |
| 490 | `plugins/rpg-mining.js` | B-WRITE | WR | users L5 |
| 491 | `plugins/rpg-mirror.js` | B-WRITE | WR | users L3 |
| 492 | `plugins/rpg-misi.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 493 | `plugins/rpg-monthly.js` | B-WRITE | WR | users L12 |
| 494 | `plugins/rpg-mulai.js` | B-WRITE | WRM | handler.limit=false L23; users L2 |
| 495 | `plugins/rpg-mulung.js` | B-WRITE | WR | users L4 |
| 496 | `plugins/rpg-ngentot.js` | B-WRITE | WR | users L2, 4–5, 26 |
| 497 | `plugins/rpg-open.js` | B-WRITE | WR | users L73 |
| 498 | `plugins/rpg-pasar.js` | B-WRITE | WR | users L31, 71, 146–148, 153–155, 160–162, 167–169, 174–176, 181–183, 188–190, 195–197, 202–204, 209–211, 216–218, 223–225, 231–233, 238–240, 245–247, 252–254, 259–261, 266–268, 273–275, 280–282, 287–289, 294–296, 301–303, 308–310, 315–317, 322–324, 329–331, 336–338, 343–345, 432–434, 439–441, 446–448, 453–455, 460–462, 467–469, 474–476, 481–483, 488–490, 495–497, 502–504, 509–511, 517–519, 524–526, 531–533, 538–540, 545–547, 552–554, 559–561, 566–568, 573–575, 580–582, 587–589, 594–596, 601–603, 608–610, 615–617, 622–624, 629–631 |
| 499 | `plugins/rpg-pelabuhan.js` | B-WRITE | WRM | handler.limit=true L160; users L3 |
| 500 | `plugins/rpg-penjara.js` | C-ADMIN-USER | WR | users L3, 10, 28 |
| 501 | `plugins/rpg-petshop.js` | B-WRITE | WR | users L4–7, 64–65, 71–72, 78–79, 85–86, 92–93, 99–100, 106–107, 113–114, 120–121, 127–128, 134–135, 141–142, 148–149 |
| 502 | `plugins/rpg-petualanganpremium.js` | B-WRITE | WRM | Fruatre.premium=true L73; users L7 |
| 503 | `plugins/rpg-phonix.js` | B-WRITE | WRM | handler.limit=true L58; users L3, 12, 18, 28–29, 41–43, 46–48 |
| 504 | `plugins/rpg-pointxp.js` | B-WRITE | WR | users L2 |
| 505 | `plugins/rpg-polisi.js` | B-WRITE | WR | users L13 |
| 506 | `plugins/rpg-profile.js` | B-READ | R | users L11 |
| 507 | `plugins/rpg-quest.js` | B-WRITE | WR | users L3 |
| 508 | `plugins/rpg-racing.js` | B-WRITE | WR | users L7 |
| 509 | `plugins/rpg-ramuan.js` | B-WRITE | WRM | handler.limit=true L291; users L13–22, 27, 30–34, 41–43, 53, 56–60, 67–69, 79, 82–86, 93–95, 105, 108–112, 119–121, 131, 134–138, 145–147, 157, 160–164, 171–173, 183, 186–190, 197–199, 209, 212–216, 223–225, 235, 238–242, 249–251, 261, 264–268, 275–277 |
| 510 | `plugins/rpg-reedem.js` | B-WRITE | WR | users L15 |
| 511 | `plugins/rpg-resetbansos.js` | C-ADMIN-RESET | WR | users L7 |
| 512 | `plugins/rpg-rift.js` | B-WRITE | WR | users L3 |
| 513 | `plugins/rpg-roket.js` | B-WRITE | WR | users L2, 4–5, 16 |
| 514 | `plugins/rpg-role.js` | B-WRITE | WR | users L5–6, 9 |
| 515 | `plugins/rpg-romawi.js` | B-WRITE | WR | users L9–10 |
| 516 | `plugins/rpg-sawer.js` | C-TRANSFER-MONEY | WR | users L10–11 |
| 517 | `plugins/rpg-shop.js` | C-EXCHANGE-LIMIT | WR | users L186 |
| 518 | `plugins/rpg-simulator.js` | C-CROSS-NAMESPACE | WR | users L11, 165, 167, 170, 175, 177, 180, 185, 187, 190, 195, 197, 200, 205, 207, 210, 225, 266–267, 310 |
| 519 | `plugins/rpg-skill.js` | B-WRITE | WR | users L2 |
| 520 | `plugins/rpg-slot.js` | B-WRITE | WR | users L36 |
| 521 | `plugins/rpg-soccer.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 522 | `plugins/rpg-status.js` | B-READ | R | users L4 |
| 523 | `plugins/rpg-taxy.js` | B-WRITE | WR | users L2 |
| 524 | `plugins/rpg-tower.js` | B-WRITE | WR | users L3 |
| 525 | `plugins/rpg-transfer.js` | C-TRANSFER-LIMIT | WR | users L56–57 |
| 526 | `plugins/rpg-ulartangga.js` | OUT | — | scope berbeda |
| 527 | `plugins/rpg-upgrade.js` | B-WRITE | WR | users L3 |
| 528 | `plugins/rpg-warnet.js` | B-WRITE | WR | users L7 |
| 529 | `plugins/rpg-work.js` | B-WRITE | WR | users L5 |
| 530 | `plugins/rpg.js` | OUT | — | scope berbeda |
| 531 | `plugins/search-applemusic.js` | A1 | M | handler.limit=true L42 |
| 532 | `plugins/search-carigrup.js` | A1 | M | handler.limit=true L113; handler.premium=true L114 |
| 533 | `plugins/search-douyinsearch.js` | A1 | M | handler.limit=true L34 |
| 534 | `plugins/search-drama.js` | A1 | M | handler.limit=true L155 |
| 535 | `plugins/search-dramabox.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 536 | `plugins/search-jobstreetsearch.js` | A1 | M | handler.limit=true L53 |
| 537 | `plugins/search-kodepos.js` | A1 | M | handler.limit=true L128 |
| 538 | `plugins/search-kurogaze.js` | A1 | M | handler.limit=true L43 |
| 539 | `plugins/search-mcaddon.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 540 | `plugins/search-npm.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 541 | `plugins/search-resep.js` | A0 | M | handler.limit=false L43 |
| 542 | `plugins/search-sakuranovel.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 543 | `plugins/search-sfile.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 544 | `plugins/search-soundmeme.js` | A0 | M | handler.limit=false L181 |
| 545 | `plugins/search-spotify.js` | A1 | M | handler.limit=true L45 |
| 546 | `plugins/search-stickerly.js` | A1 | M | handler.limit=true L71 |
| 547 | `plugins/search-tiktok.js` | A1 | M | handler.limit=true L66 |
| 548 | `plugins/search-uptodown.js` | A0 | M | handler.limit=false L129 |
| 549 | `plugins/search-webton.js` | A1 | M | handler.limit=true L44 |
| 550 | `plugins/search-wiki.js` | A0 | M | handler.limit=false L74 |
| 551 | `plugins/searchcode.js` | A0 | M | handler.limit=false L53 |
| 552 | `plugins/self-public.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 553 | `plugins/sertifikat-darksistem.js` | A1 | M | handler.limit=true L29 |
| 554 | `plugins/set-redeem.js` | C-OWNER-REDEEM-CONFIG | — | OWNER-REDEEM-CONFIG |
| 555 | `plugins/sound-mangkane1.js` | A0 | M | handler.limit=false L21 |
| 556 | `plugins/sound-mangkane2.js` | A0 | M | handler.limit=false L20 |
| 557 | `plugins/sound-music.js` | A0 | M | handler.limit=false L47 |
| 558 | `plugins/sound-sad.js` | A1 | M | handler.limit=true L30 |
| 559 | `plugins/sound.js` | A0 | M | handler.limit=false L24 |
| 560 | `plugins/soundmeme.js` | A1 | M | handler.limit=true L92 |
| 561 | `plugins/spamtag.js` | B-READ | R | users L21 |
| 562 | `plugins/stalk-ff.js` | OUT | — | scope berbeda |
| 563 | `plugins/stalk-github.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 564 | `plugins/stalk-ig.js` | A1 | M | handler.limit=true L46 |
| 565 | `plugins/stalk-ml.js` | A0 | M | handler.limit=false L83 |
| 566 | `plugins/stalk-roblox.js` | A1 | M | handler.limit=true L49 |
| 567 | `plugins/stalk-ttstalk.js` | A1 | M | handler.limit=true L49 |
| 568 | `plugins/stalk-twitter.js` | A1 | M | handler.limit=true L111 |
| 569 | `plugins/stalk-wa.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 570 | `plugins/sticker-animebrat.js` | A1 | M | handler.limit=true L41 |
| 571 | `plugins/sticker-animebrat2.js` | A1 | M | handler.limit=true L37 |
| 572 | `plugins/sticker-attp.js` | A0 | M | handler.limit=false L180 |
| 573 | `plugins/sticker-audiosticker.js` | B-READ | RM | handler.limit=1 L402; users L380 |
| 574 | `plugins/sticker-brat2.js` | A1 | M | handler.limit=true L25 |
| 575 | `plugins/sticker-brat3.js` | A1 | M | handler.premium=false L107; handler.limit=true L108 |
| 576 | `plugins/sticker-bratvid2.js` | A1 | M | handler.limit=true L56 |
| 577 | `plugins/sticker-emojimix.js` | A1 | M | handler.limit=true L25 |
| 578 | `plugins/sticker-fstik.js` | AP | M | handler.premium=true L322 |
| 579 | `plugins/sticker-meme.js` | A1 | M | handler.limit=true L62 |
| 580 | `plugins/sticker-qc.js` | A1 | M | handler.limit=true L67 |
| 581 | `plugins/sticker-ryoyamada.js` | A0 | M | handler.limit=false L31 |
| 582 | `plugins/sticker-search.js` | A1 | M | handler.limit=true L55 |
| 583 | `plugins/sticker-sticker.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 584 | `plugins/sticker-telegram.js` | AP | M | handler.limit=false L52; handler.premium=true L53 |
| 585 | `plugins/sticker-tenor.js` | A1 | M | handler.limit=true L48 |
| 586 | `plugins/sticker-toimg.js` | A1 | M | handler.limit=true L61 |
| 587 | `plugins/sticker-tovideo.js` | A1 | M | handler.limit=2 L29 |
| 588 | `plugins/sticker-wm.js` | AP | M | handler.premium=true L28 |
| 589 | `plugins/stickerly.js` | A1 | M | handler.limit=true L151 |
| 590 | `plugins/stiker-nekopack.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 591 | `plugins/stikwiki.js` | A1 | M | handler.limit=true L41 |
| 592 | `plugins/store-addlist.js` | A0 | M | handler.limit=false L128 |
| 593 | `plugins/store-cancel.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 594 | `plugins/store-delorder.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 595 | `plugins/store-done.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 596 | `plugins/store-listorder.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 597 | `plugins/store-order.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 598 | `plugins/store-payment.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 599 | `plugins/story-anime.js` | A1 | M | handler.limit=true L9 |
| 600 | `plugins/survival.js` | OUT | — | scope berbeda |
| 601 | `plugins/tafsirmimpi.js` | A1 | M | handler.limit=true L33 |
| 602 | `plugins/tebak-game.js` | A0 | M | handler.limit=false L95 |
| 603 | `plugins/tebakwarna.js` | A0 | M | handler.limit=false L104 |
| 604 | `plugins/tempmail.js` | AP | M | handler.premium=true L156 |
| 605 | `plugins/tes.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 606 | `plugins/tohijab.js` | A1 | M | handlerHijab.limit=true L59 |
| 607 | `plugins/tool-calc.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 608 | `plugins/tool-cekhost.js` | A0 | M | handler.limit=false L300 |
| 609 | `plugins/tool-cekml.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 610 | `plugins/tool-chord.js` | A1 | M | handler.limit=true L29 |
| 611 | `plugins/tool-gmaps.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 612 | `plugins/tool-ip.js` | A1 | M | handler.limit=true L18 |
| 613 | `plugins/tool-jadwaltv.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 614 | `plugins/tool-morse.js` | A0 | M | handler.limit=false L63 |
| 615 | `plugins/tool-qrcode.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 616 | `plugins/tool-readmore.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 617 | `plugins/tool-readviewonce.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 618 | `plugins/tool-spamwa.js` | A1 | M | handler.limit=10 L32 |
| 619 | `plugins/tool-stalker.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 620 | `plugins/tool-translate.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 621 | `plugins/tool-uppastebin.js` | A0 | M | handler.limit=false L34 |
| 622 | `plugins/tool-ytstalk.js` | A1 | M | handler.limit=true L42 |
| 623 | `plugins/tools-amdata.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 624 | `plugins/tools-antitagsw.js` | OUT | — | scope berbeda |
| 625 | `plugins/tools-ascii.js` | A1 | M | handler.limit=true L161 |
| 626 | `plugins/tools-breach.js` | A1 | M | handler.limit=true L87 |
| 627 | `plugins/tools-catbox.js` | A1 | M | handler.limit=true L37 |
| 628 | `plugins/tools-cekidch.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 629 | `plugins/tools-cekidch2.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 630 | `plugins/tools-cekresi.js` | A1 | M | handler.limit=true L180 |
| 631 | `plugins/tools-cekweb.js` | A0 | M | handler.limit=false L45 |
| 632 | `plugins/tools-codepromt.js` | A1 | M | handler.limit=true L179 |
| 633 | `plugins/tools-ekspedisilist.js` | A0 | M | handler.limit=false L18 |
| 634 | `plugins/tools-encode.js` | A0 | M | handler.limit=false L77 |
| 635 | `plugins/tools-gmaps.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 636 | `plugins/tools-gsmarena.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 637 | `plugins/tools-hapuswm.js` | A1 | M | handler.limit=true L68 |
| 638 | `plugins/tools-hd.js` | A1 | M | handler.limit=true L43 |
| 639 | `plugins/tools-hdvid.js` | A1 | M | handler.limit=true L89 |
| 640 | `plugins/tools-image.js` | A1 | M | handler.limit=true L57 |
| 641 | `plugins/tools-iqc.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 642 | `plugins/tools-logopronhub.js` | A0 | M | handler.limit=false L78 |
| 643 | `plugins/tools-mikutalk.js` | A1 | M | handler.limit=true L27 |
| 644 | `plugins/tools-nik.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 645 | `plugins/tools-npmshield.js` | A1 | M | handler.limit=true L81 |
| 646 | `plugins/tools-numbgen.js` | A0 | M | handler.limit=false L90 |
| 647 | `plugins/tools-ocr.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 648 | `plugins/tools-pastebin.js` | A1 | M | handler.limit=true L24 |
| 649 | `plugins/tools-proxy.js` | A1 | M | handler.limit=true L52 |
| 650 | `plugins/tools-readqr.js` | A1 | M | handler.limit=true L57 |
| 651 | `plugins/tools-redirect.js` | A0 | M | handler.limit=false L31 |
| 652 | `plugins/tools-removebg.js` | A1 | M | handler.limit=true L46 |
| 653 | `plugins/tools-removevocal.js` | A1 | M | handler.limit=true L104 |
| 654 | `plugins/tools-rvo.js` | A1 | M | handler.limit=true L19 |
| 655 | `plugins/tools-s2c.js` | A0 | M | handler.limit=false L76 |
| 656 | `plugins/tools-sharetext.js` | A1 | M | handler.limit=true L28 |
| 657 | `plugins/tools-ssweb.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 658 | `plugins/tools-tembox.js` | A1 | M | handler.limit=true L75 |
| 659 | `plugins/tools-tomp3.js` | A1 | M | handler.limit=true L103 |
| 660 | `plugins/tools-unblur.js` | A1 | M | handler.limit=true L37 |
| 661 | `plugins/tools-upch.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 662 | `plugins/tools-vgist.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 663 | `plugins/tools-waifutagger.js` | A1 | M | handler.limit=true L60 |
| 664 | `plugins/tools-whatmusic.js` | A1 | M | handler.limit=true L63 |
| 665 | `plugins/tourl.js` | A0 | M | handler.limit=false L91 |
| 666 | `plugins/tourl2.js` | A0 | M | handler.limit=false L52 |
| 667 | `plugins/transcibe.js` | A1 | M | handler.limit=true L47 |
| 668 | `plugins/tts-anime.js` | A1 | M | handler.limit=true L109 |
| 669 | `plugins/tts-nahida.js` | A1 | M | handler.limit=true L16 |
| 670 | `plugins/tts-ondoku.js` | A1 | M | handler.limit=true L57 |
| 671 | `plugins/ttsai.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 672 | `plugins/ttsba.js` | A1 | M | handler.limit=true L105; handler.premium=false L106 |
| 673 | `plugins/tweetmaker.js` | A0 | M | handler.limit=false L59 |
| 674 | `plugins/uhdpaper.js` | A1 | M | handler.limit=true L47 |
| 675 | `plugins/vn.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 676 | `plugins/waalaikumsalam2.js` | OUT | — | Tidak ada akses relevan terdeteksi; source ikut dipindai. |
| 677 | `plugins/wallsearch.js` | A1 | M | handler.limit=true L41 |
| 678 | `plugins/whatanime.js` | A1 | M | handler.limit=true L125 |
| 679 | `plugins/xnxx.js` | AP | M | handler.premium=true L31 |
| 680 | `plugins/xp-profile.js` | B-READ | R | users L11 |
| 681 | `plugins/yta.js` | A1 | M | handler.limit=true L103 |
| 682 | `plugins/ytmp4.js` | A1 | M | handler.limit=true L112 |
| 683 | `plugins/ytpost.js` | A1 | M | handler.limit=true L36 |
| 684 | `plugins/yts.js` | A1 | M | handler.limit=true L46 |
| 685 | `plugins/ytv.js` | A1 | M | handler.limit=true L66 |
| 686 | `plugins/zeta.js` | A0 | M | handler.premium=false L103 |

## 10. Verifikasi hasil dan gerbang berikutnya

- Rekonsiliasi manifest lulus: 686 path unik; jumlah kategori =686; semua 307 deklarasi limit serta 48 deklarasi premium terpetakan; 20 penulis/init dan 7 pembaca saldo historis terdaftar. Seluruh 355 lokasi metadata dan 854 ekspresi mutasi user AST dicocokkan kembali dengan teks/baris sumber.
- Parser modern 684/686; dua kegagalan source diverifikasi dengan node --check, tidak diperbaiki. Tidak ada import atau runtime command plugin pada tahap ini.
- Pemeriksaan silang sumber tambahan menempatkan perubahan shared bots.stock/simulator, moderasi akun, pemasangan ulang akun setelah await, input policy owner dan filesystem bypass di C; SN identitas dicatat sebagai pendamping B. Inferensi statis tidak diklaim sebagai tes runtime.
- Fingerprint gabungan baseline plugin (SHA-256 atas baris path + NUL + SHA-256 file + newline, path terurut): `0ed79b24164ad0882868d79d3d8fc02390aaa44cd85d299791de496e98b56d6d`. Digunakan hanya untuk verifikasi integritas snapshot, bukan data user.
- Pemeriksaan integritas akhir lulus: seluruh 854 berkas baseline identik, tidak ada penghapusan, database produksi dan 686 plugin identik, status Git lama serta HEAD tetap, dan satu tambahan repo saja: `PLUGIN_MIGRATION_PLAN.md`. Ketiga skrip sementara (scan/build/verify) di scratch luar repo telah dihapus setelah validasi; inventaris/hash hasil tetap di luar repo.
- **Gerbang:** berhenti pada triase. Belum ada file plugin/helper/database yang dimigrasikan. Pilih/otorisasi batch kecil berikutnya sebelum mengedit kode.

