/*
✨ YuriPuki
💫 Nama Fitur: Daftar
🤖 Type : Plugin ESM
🔗 Sumber : https://whatsapp.com/channel/0029VbATaq46BIErAvF4mv2c
*/

import { createHash } from 'crypto'
import moment from 'moment-timezone'
import fs from 'fs'
import { transactUser } from '../lib/user-service.js'

let Reg = /^([\w\s]+),(\d{1,3})$/i

let handler = async function (m, { text, usedPrefix, command, conn }) {
  const sn = createHash('md5').update(m.userJid).digest('hex')
  let rejection
  const user = await transactUser(m.userJid, (user) => {
    if (user.registered) {
      rejection = 'registered'
      return { cancelled: true }
    }

    const match = Reg.exec(text)
    const [, name, ageStr] = match || []
    const age = parseInt(ageStr)

    if (!match) rejection = `Ketik dengan format:\n\n*${usedPrefix + command} namamu,umurmu*\n\nContoh:\n*${usedPrefix + command} hilman,18*`
    else if (!name || !age) rejection = '*Nama atau umur tidak valid!*'
    else if (name.length > 100) rejection = 'Nama maksimal 100 karakter.'
    else if (age < 5 || age > 100) rejection = 'Umur harus antara 5 - 100 tahun.'
    if (rejection) return { cancelled: true }

    user.name = name.trim()
    user.age = age
    user.regTime = +new Date()
    user.registered = true
  })

  if (rejection === 'registered') throw `❗ Kamu sudah terdaftar!\n\nMau daftar ulang?\nKetik:\n*${usedPrefix}unreg ${sn}*`
  if (rejection) return m.reply(rejection)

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