<p align="center">
  <img src="https://raw.githubusercontent.com/himanackerman/Image/main/1768265694471-117.jpeg" width="380"/>
</p>

<h1 align="center">NAGATO MD</h1>
<p align="center"><b>WhatsApp Multi-Device Bot</b></p>

<p align="center">
  <img src="https://img.shields.io/github/stars/himanackerman/RYO-YAMADA-MD-?style=flat-square">
  <img src="https://img.shields.io/github/forks/himanackerman/RYO-YAMADA-MD-?style=flat-square">
  <a href="">
    <img src="https://img.shields.io/badge/WHATSAPP_CHANNEL-25D366?style=flat-square&logo=whatsapp&logoColor=white">
  </a>
</p>

---

## 🌙 Tentang Bot

**NAGATO MD** adalah bot WhatsApp multi-device dengan sistem plugin yang fleksibel.  
Bot ini dibuat untuk hiburan, utilitas, downloader, dan otomatisasi grup maupun chat pribadi.

Cocok digunakan untuk:
- 📥 Download media
- 🎮 Game & fun command
- 👥 Manajemen grup
- ✨ AI tools
- 🖼️ Sticker maker

---

## 📝 Daftar Isi

- [✨ Fitur Utama](#-fitur-utama)
- [💡 Contoh Penggunaan](#-contoh-penggunaan)
- [⚠️ Catatan](#️-catatan)
- [❤️ Thanks](#️-thanks)

---

## ✨ Fitur Utama

Bot ini dilengkapi dengan berbagai fitur yang terorganisir dalam plugin.

| Kategori           | Deskripsi                                                      |
| ------------------ | -------------------------------------------------------------- |
| **AI Tools**        | Chat AI, prompt tools, generator teks.                        |
| **Downloader**      | TikTok, YouTube, Instagram, Facebook, dll.                    |
| **Hiburan**         | Truth, Dare, Tebak Gambar, RPG, dan game lainnya.             |
| **Manajemen Grup**  | Welcome, Anti Link, Kick, Hidetag, dll.                       |
| **Utilitas**        | QR Generator, Convert Tools, Media Tools.                     |
| **Sticker**         | Sticker maker + watermark.                                   |
| **Sistem Level**    | XP, level, limit, profile user.                               |
| **Owner Tools**     | Broadcast, reset data, maintenance.                           |

---

## 💡 Contoh Penggunaan

### ▶️ Membuat Sticker
Kirim gambar dengan caption:
```
.sticker
```

### ▶️ Membuat Audio Sticker

- Kirim/reply **foto, GIF, atau stiker** dengan `.audiosticker`, lalu kirim **audio/voice note/video** ke chat yang sama dalam **60 detik**. Sesi terpisah untuk setiap pengirim, termasuk di grup.
- Kirim/reply **video maksimal 25 detik** dengan `.audiosticker` untuk langsung membuat stiker animasi dengan suara video. Video tanpa jalur audio membuka sesi untuk suara terpisah.
- Foto yang di-reply ke audio, atau audio yang di-reply ke foto, dapat langsung digabung dengan perintah yang sama.
- Audio yang lebih panjang dipotong menjadi **25 detik**. Batas input **20 MB**; stiker hasil maksimal **880 KiB**.
- Pack/author default mengikuti `global.stickpack` dan `global.stickauth`. Custom: `.audiosticker Nama Pack|Author`. Batalkan: `.audiosticker batal`.
- Alias: `.stikeraudio`, `.stickeraudio`, `.figurinhasom`, `.saudio`. Memakai **1 limit per command**; media lanjutan tanpa command tidak memakai limit tambahan.

Membutuhkan `ffmpeg` dan `ffprobe` dengan encoder `libwebp`/`libopus`, serta dependency `sharp` dan `node-webpmux` yang sudah ada di proyek. Jalankan `npm run test:audiosticker` untuk pemeriksaan offline.

**Kompatibilitas:** format Audio Sticker memakai field protobuf tambahan yang belum ada dalam schema Baileys resmi. Shim hanya menambah field tersebut saat pengiriman, tanpa mengganti library atau menyunting `node_modules`. Tes lokal memeriksa konversi, metadata, encoding, dan sesi; tampilan serta pemutaran suara tetap perlu dicoba pada aplikasi WhatsApp penerima.

### ▶️ Download Video TikTok
```
.tiktok https://vt.tiktok.com/xxxx
```

### ▶️ Download Video Instagram
```
.ig https://www.instagram.com/p/xxxx
```

### ▶️ Download Lagu
```
.play judul lagu
```

### ▶️ Chat AI
```
.ai rekomendasi anime romance
```

### ▶️ Game & Fun
```
.truth
.dare
.tebakgambar
```

### ▶️ Menampilkan Menu
```
.menu
.allmenu
.menu tags
```

---

## ⚠️ Catatan

- Gunakan bot dengan bijak.
- Jangan spam command.
- Beberapa fitur hanya bisa digunakan admin atau owner.
- Jika bot tidak merespon, tunggu beberapa saat.

---

## ❤️ Thanks

Base by **ShirokamiRyzen**  
https://github.com/ShirokamiRyzen/Nao-MD

---

<p align="center">
<i>NAGATO MD — Simple, Fast, Modular WhatsApp Bot</i>
</p>
