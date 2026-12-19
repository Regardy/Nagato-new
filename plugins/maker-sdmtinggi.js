/**
 * ✧ ToSdmTinggi (URL) - Maker ✧ ───────────────────────
 * • Type   : Plugin ESM
 */

import { createCanvas, FONTS, drawImageCover, imageFromUrl, roundRect } from '../lib/maker-utils.js'

let handler = async (m, { args, conn }) => {
  await conn.sendMessage(m.chat, { react: { text: '⏳', key: m.key } })

  try {
    let url = args[0]
    if (!url || !/^https?:\/\//i.test(url)) {
      throw '*📸 Kirim perintah seperti ini:*\n*.tosdmtinggi https://example.com/gambar.jpg*'
    }

    const img = await imageFromUrl(url)
    if (!img) throw '*⚠️ Gagal memproses gambar! Pastikan URL valid dan gambar dapat diakses.*'

    const width = 720
    const height = 720
    const canvas = createCanvas(width, height)
    const ctx = canvas.getContext('2d')

    drawImageCover(ctx, img, 0, 0, width, height)

    const grad = ctx.createLinearGradient(0, 0, width, height)
    grad.addColorStop(0, 'rgba(120,53,15,0.12)')
    grad.addColorStop(0.55, 'rgba(234,179,8,0.10)')
    grad.addColorStop(1, 'rgba(24,24,27,0.85)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, width, height)

    // crown
    ctx.fillStyle = '#facc15'
    ctx.strokeStyle = '#713f12'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(width / 2 - 90, 130)
    ctx.lineTo(width / 2 - 62, 58)
    ctx.lineTo(width / 2 - 22, 106)
    ctx.lineTo(width / 2, 44)
    ctx.lineTo(width / 2 + 22, 106)
    ctx.lineTo(width / 2 + 62, 58)
    ctx.lineTo(width / 2 + 90, 130)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()

    ctx.fillStyle = '#1e293b'
    roundRect(ctx, 70, 540, width - 140, 128, 22)
    ctx.fill()
    ctx.strokeStyle = '#facc15'
    ctx.lineWidth = 5
    roundRect(ctx, 70, 540, width - 140, 128, 22)
    ctx.stroke()

    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#facc15'
    ctx.font = `bold 62px ${FONTS.black}`
    ctx.fillText('SDM TINGGI', width / 2, 590)
    ctx.fillStyle = '#fef9c3'
    ctx.font = `bold 22px ${FONTS.bold}`
    ctx.fillText('SIAP KERJA • SIAP SUKSES', width / 2, 636)

    await conn.sendMessage(m.chat, {
      image: canvas.toBuffer('image/png'),
      caption: '*✅ Sukses! Gambar lu udah diubah jadi SDM Tinggi* 😎',
      quoted: m
    })
  } catch (e) {
    await conn.sendMessage(m.chat, {
      text: typeof e === 'string' ? e : '*❌ Terjadi kesalahan internal saat memproses gambar.*',
      quoted: m
    })
  } finally {
    await conn.sendMessage(m.chat, { react: { text: '', key: m.key } })
  }
}

handler.help = ['tosdmtinggi']
handler.tags = ['maker']
handler.command = /^(tosdmtinggi|sdmtinggi)$/i
handler.limit = true
handler.register = true

export default handler
