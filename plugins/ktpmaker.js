import { createCanvas, FONTS, drawImageCover, imageFromBuffer, roundRect } from '../lib/maker-utils.js'

let handler = async (m, { conn, text, usedPrefix, command }) => {
  let q = m.quoted ? m.quoted : m
  let mime = (q.msg || q).mimetype || ""

  if (!mime) return m.reply(`📸 Kirim atau reply foto dengan caption:
${usedPrefix + command} provinsi|kota|nik|nama|ttl|jenis_kelamin|golongan_darah|alamat|rt/rw|kel/desa|kecamatan|agama|status|pekerjaan|kewarganegaraan|masa_berlaku|terbuat

🧩 Contoh:
${usedPrefix + command} Jawa Barat|Bandung|1234567890123456|Ytta|Bandung 10-10-2007|Laki-laki|A|Jl Acumalaka no.21|002/001|Sukajadi|Sukajadi|Islam|Belum kawin|Pegawai Swasta|WNI|Seumur hidup|01-01-2025`)

  let data = text.split("|")
  if (data.length < 16) return m.reply("⚠️ Format tidak lengkap! Harus ada 16 data dipisah tanda `|`")

  m.reply("⏳ Sedang membuat KTP kamu...")

  try {
    const photoBuffer = await q.download()
    const photo = await imageFromBuffer(photoBuffer)

    const width = 1000
    const height = 640
    const canvas = createCanvas(width, height)
    const ctx = canvas.getContext('2d')

    const grad = ctx.createLinearGradient(0, 0, width, height)
    grad.addColorStop(0, '#d7effa')
    grad.addColorStop(1, '#b9dff0')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, width, height)

    ctx.strokeStyle = '#0f172a'
    ctx.lineWidth = 3
    roundRect(ctx, 18, 18, width - 36, height - 36, 18)
    ctx.stroke()

    ctx.fillStyle = '#0f172a'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    ctx.font = `bold 34px ${FONTS.bold}`
    ctx.fillText(`PROVINSI ${data[0].toUpperCase()}`, width / 2, 36)
    ctx.font = `bold 30px ${FONTS.bold}`
    ctx.fillText(data[1].toUpperCase(), width / 2, 76)

    ctx.font = `bold 42px ${FONTS.bold}`
    ctx.fillText(data[2], width / 2, 132)

    ctx.textAlign = 'left'
    const rows = [
      ['Nama', data[3]],
      ['Tempat/Tgl Lahir', data[4]],
      ['Jenis Kelamin', `${data[5]}    Gol. Darah: ${data[6]}`],
      ['Alamat', data[7]],
      ['RT/RW', data[8]],
      ['Kel/Desa', data[9]],
      ['Kecamatan', data[10]],
      ['Agama', data[11]],
      ['Status Perkawinan', data[12]],
      ['Pekerjaan', data[13]],
      ['Kewarganegaraan', data[14]]
    ]

    let y = 204
    for (const [label, value] of rows) {
      ctx.fillStyle = '#0f172a'
      ctx.font = `17px ${FONTS.regular}`
      ctx.fillText(label, 64, y)
      ctx.fillText(':', 265, y)
      let size = 22
      while (size > 14) {
        ctx.font = `bold ${size}px ${FONTS.bold}`
        if (ctx.measureText(String(value)).width <= 470) break
        size -= 1
      }
      ctx.fillText(String(value), 286, y - 2)
      y += 33
    }

    ctx.font = `17px ${FONTS.regular}`
    ctx.fillStyle = '#0f172a'
    ctx.fillText('Masa Berlaku', 64, 574)
    ctx.fillText(':', 265, 574)
    ctx.font = `bold 20px ${FONTS.bold}`
    ctx.fillText(data[15] || 'Seumur hidup', 286, 572)
    ctx.font = `16px ${FONTS.regular}`
    ctx.fillStyle = '#334155'
    ctx.fillText(`${data[1]}, ${data[16] || '-'}`, 640, 600)

    if (photo) {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(752, 150, 202, 242)
      ctx.strokeStyle = '#94a3b8'
      ctx.lineWidth = 2
      ctx.strokeRect(752, 150, 202, 242)
      ctx.save()
      roundRect(ctx, 754, 152, 198, 238, 6)
      ctx.clip()
      drawImageCover(ctx, photo, 754, 152, 198, 238)
      ctx.restore()
    } else {
      ctx.strokeStyle = '#94a3b8'
      ctx.strokeRect(752, 150, 202, 242)
      ctx.fillStyle = '#64748b'
      ctx.textAlign = 'center'
      ctx.font = `18px ${FONTS.regular}`
      ctx.fillText('FOTO', 853, 262)
    }

    await conn.sendMessage(m.chat, { image: canvas.toBuffer('image/png'), caption: "✅ KTP Berhasil dibuat!" }, { quoted: m })

  } catch (e) {
    console.error(e)
    m.reply("❌ Gagal membuat KTP! Pastikan format benar dan foto valid.")
  }
}

handler.help = ["ktp"]
handler.tags = ["maker"]
handler.command = /^ktp$/i
handler.limit = true

export default handler
