/**
  お · ─ Plugin By NAGATO
  ｜ ⦿ Name: MPLS Maker
  ｜ ⦿ Type: ESM Plugins
  ｜ ⦿ Desc: Ubah foto jadi gaya MPLS 😆
  お · ─────────────
*/

import { createCanvas, FONTS, drawImageCover, imageFromBuffer, fitText, roundRect } from '../lib/maker-utils.js'

let handler = async (m, { conn }) => {
  let q = m.quoted ? m.quoted : m
  let mime = (q.msg || q).mimetype || ''
  if (!/image/.test(mime)) return m.reply('🖼️ Kirim atau reply gambar dengan caption *.mpls*')

  await m.reply('🍭 Tunggu bentar...')
  try {
    let imgBuffer = await q.download?.()
    let img = await imageFromBuffer(imgBuffer)
    if (!img) throw new Error('Gambar tidak valid')

    const width = 720
    const height = 720
    const canvas = createCanvas(width, height)
    const ctx = canvas.getContext('2d')

    ctx.fillStyle = '#0f172a'
    ctx.fillRect(0, 0, width, height)
    drawImageCover(ctx, img, 0, 0, width, height)

    const grad = ctx.createLinearGradient(0, height * 0.55, 0, height)
    grad.addColorStop(0, 'rgba(14,116,144,0)')
    grad.addColorStop(1, 'rgba(14,116,144,0.92)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, width, height)

    ctx.strokeStyle = '#22d3ee'
    ctx.lineWidth = 14
    roundRect(ctx, 14, 14, width - 28, height - 28, 34)
    ctx.stroke()

    const fitted = fitText(ctx, 'ANAK MPLS', {
      maxWidth: width - 100,
      maxHeight: 130,
      maxSize: 112,
      minSize: 40,
      lineHeight: 1,
      family: FONTS.black
    })
    ctx.fillStyle = '#ffffff'
    ctx.strokeStyle = '#0e7490'
    ctx.lineWidth = 10
    ctx.lineJoin = 'round'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    let y = 500
    for (const line of fitted.lines) {
      ctx.strokeText(line, width / 2, y)
      ctx.fillText(line, width / 2, y)
      y += fitted.lineHeight
    }

    ctx.fillStyle = '#fef08a'
    ctx.font = `bold 34px ${FONTS.bold}`
    ctx.fillText('★ MPLS 2026 ★', width / 2, y + 14)

    await conn.sendFile(m.chat, canvas.toBuffer('image/png'), 'mpls.png', '✨ Jadi anak MPLS 😆', m)
  } catch {
    await m.reply('❌ Gagal proses gambar.')
  }
}

handler.help = ['mpls']
handler.tags = ['maker']
handler.command = /^mpls$/i
handler.limit = true

export default handler
