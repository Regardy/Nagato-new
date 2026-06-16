/*
✨ YuriPuki
💫 Nama Fitur: Daftar
🤖 Type : Plugin ESM
🔗 Sumber : https://whatsapp.com/channel/0029VbATaq46BIErAvF4mv2c
*/

import { createHash } from 'crypto'
import moment from 'moment-timezone'
import fs from 'fs'

let Reg = /^([\w\s]+),(\d{1,3})$/i

let handler = async function (m, { text, usedPrefix, command, conn }) {
  // ========================================================
  // 🔓 SINKRONISASI JID UTAMA (ANTI BUG LID & RE-MAPPING)
  // ========================================================
  let JID_USER = m.sender
  if (m.sender && (m.sender.endsWith('@lid') || m.sender.startsWith('1735'))) {
    const resolved = await conn.findUserId(m.sender).catch(() => null)
    if (resolved && resolved.phoneNumber) {
      JID_USER = resolved.phoneNumber.split('@')[0] + '@s.whatsapp.net'
    }
  }

  // Ambil database user berdasarkan JID_USER yang sudah bersih
  let user = global.db.data.users[JID_USER]
  if (!user) {
    global.db.data.users[JID_USER] = { premiumTime: 0, limit: 10, lastWarn: 0, level: 0, exp: 0, role: 'Newbie' }
    user = global.db.data.users[JID_USER]
  }

  // Generate Serial Number (SN) menggunakan JID_USER yang sudah valid
  let sn = createHash('md5').update(JID_USER).digest('hex')

  // 1. CEK APAKAH USER SUDAH TERDAFTAR
  if (user.registered) throw `❗ Kamu sudah terdaftar!\n\nMau daftar ulang?\nKetik:\n*${usedPrefix}unreg ${sn}*`

  // 2. VALIDASI FORMAT REGISTRASI
  if (!Reg.test(text)) {
    return m.reply(`Ketik dengan format:\n\n*${usedPrefix + command} namamu,umurmu*\n\nContoh:\n*${usedPrefix + command} hilman,18*`)
  }

  let [_, name, ageStr] = text.match(Reg)
  let age = parseInt(ageStr)

  if (!name || !age) return m.reply('*Nama atau umur tidak valid!*')
  if (name.length > 100) return m.reply('Nama maksimal 100 karakter.')
  if (age < 5 || age > 100) return m.reply('Umur harus antara 5 - 100 tahun.')

  // 3. SIMPAN DATA KE DATABASE UTAMA
  user.name = name.trim()
  user.age = age
  user.regTime = +new Date()
  user.registered = true

  // 4. ATUR WAKTU DAN TANGGAL BERHASIL
  let d = new Date(new Date() + 3600000)
  let locale = 'id'
  let week = d.toLocaleDateString(locale, { weekday: 'long' })
  let date = d.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })
  let wibh = moment.tz('Asia/Jakarta').format('HH')
  let wibm = moment.tz('Asia/Jakarta').format('mm')
  let wibs = moment.tz('Asia/Jakarta').format('ss')
  let wktuwib = `${wibh} H ${wibm} M ${wibs} S`

  // 5. PENANGANAN FOTO PROFIL (LOKAL FALLBACK SECARA AMAN)
  let pp
  try {
    pp = await conn.profilePictureUrl(m.sender, 'image')
  } catch {
    pp = './src/avatar_contact.png'
  }

  let caption = `
「 *PENDAFTARAN BERHASIL* 」
│ ✅ *Status:* Terdaftar
│ ✨ *Nama:* ${user.name}
│ 🎂 *Umur:* ${user.age} Tahun
│ 🔐 *SN Key:* ${sn}
│ 
│ 📅 *Tanggal:* ${week}, ${date}
│ ⏰ *Waktu:* ${wktuwib}

Selamat datang di sistem bot!
Data kamu sudah tersimpan di database.
Semoga harimu menyenangkan~!
`.trim()

  // ========================================================
  // 📡 PROSES FILTERING DAN PENGIRIMAN MEDIA BUTTONS JALUR LANGSUNG
  // ========================================================
  if (typeof pp === 'string' && pp.startsWith('http')) {
    
    // JALUR A: Kirim tombol + GAMBAR PROFIL INTERNET (Tombol langsung di dalam)
    await conn.sendMessage(m.chat, {
      image: { url: pp },
      caption: caption,
      footer: 'Nagata Bot',
      buttons: [{ text: '📂 Menu Utama', id: '.menu' }]
    }, { quoted: m })

  } else {

    // JALUR B: Kirim tombol + GAMBAR LOKAL / TEKS MURNI (Tombol langsung di dalam)
    if (fs.existsSync(pp)) {
      await conn.sendMessage(m.chat, {
        image: fs.readFileSync(pp), 
        caption: caption,
        footer: 'Nagata Bot',
        buttons: [{ text: '📂 Menu Utama', id: '.menu' }]
      }, { quoted: m })
    } else {
      await conn.sendMessage(m.chat, {
        text: caption,
        footer: 'Nagata Bot',
        buttons: [{ text: '📂 Menu Utama', id: '.menu' }]
      }, { quoted: m })
    }

  }
}

handler.help = ['daftar']
handler.tags = ['main']
handler.command = /^(daftar|verify|reg(ister)?)$/i

export default handler