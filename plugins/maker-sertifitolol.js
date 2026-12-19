/*
Sertifikat Tolol
Plugin ESM
*/

import { createCanvas, FONTS, fitText, roundRect } from '../lib/maker-utils.js'

let handler = async (m, { text, conn }) => {
  if (!text) return m.reply('⚠️ Masukkan nama untuk sertifikatnya!\n\nContoh:\n.sertiftolol Hilman')

  try {
    const width = 900
    const height = 640
    const canvas = createCanvas(width, height)
    const ctx = canvas.getContext('2d')

    const grad = ctx.createLinearGradient(0, 0, width, height)
    grad.addColorStop(0, '#fffdf5')
    grad.addColorStop(1, '#e0f2fe')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, width, height)

    ctx.strokeStyle = '#1d4ed8'
    ctx.lineWidth = 10
    roundRect(ctx, 26, 26, width - 52, height - 52, 16)
    ctx.stroke()
    ctx.strokeStyle = '#f59e0b'
    ctx.lineWidth = 3
    roundRect(ctx, 44, 44, width - 88, height - 88, 12)
    ctx.stroke()

    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'

    ctx.fillStyle = '#1d4ed8'
    ctx.font = `20px ${FONTS.bold}`
    ctx.fillText('SERTIFIKAT RESMI KEBODOHAN', width / 2, 88)

    ctx.fillStyle = '#b91c1c'
    ctx.font = `82px ${FONTS.black}`
    ctx.fillText('SERTIFIKAT TOLOL', width / 2, 138)

    ctx.fillStyle = '#334155'
    ctx.font = `26px ${FONTS.regular}`
    ctx.fillText('Dengan bangga diberikan kepada:', width / 2, 270)

    const fitted = fitText(ctx, text, {
      maxWidth: width - 190,
      maxHeight: 110,
      maxSize: 68,
      minSize: 28,
      lineHeight: 1.1,
      family: FONTS.black,
      maxLines: 2
    })
    ctx.fillStyle = '#0f172a'
    ctx.font = `${fitted.size}px ${FONTS.black}`
    let y = 330
    for (const line of fitted.lines) {
      ctx.fillText(line, width / 2, y)
      y += fitted.lineHeight
    }

    ctx.strokeStyle = '#94a3b8'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(230, 468)
    ctx.lineTo(width - 230, 468)
    ctx.stroke()

    ctx.fillStyle = '#475569'
    ctx.font = `22px ${FONTS.regular}`
    ctx.fillText('Telah berhasil membuktikan bahwa tolol itu bakat, bukan sekadar kebetulan.', width / 2, 490)

    ctx.fillStyle = '#f59e0b'
    ctx.beginPath()
    ctx.arc(width - 190, 538, 36, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#7c2d12'
    ctx.font = `bold 13px ${FONTS.bold}`
    ctx.fillText('100%', width - 190, 524)
    ctx.fillText('TOLOL', width - 190, 540)

    ctx.fillStyle = '#334155'
    ctx.font = `20px ${FONTS.regular}`
    ctx.fillText(new Date().toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta' }), 200, 560)

    await conn.sendFile(m.chat, canvas.toBuffer('image/png'), 'sertif.png', `🏅 Sertifikat untuk: *${text}*`, m)
  } catch (e) {
    console.error(e)
    m.reply('❌ Gagal membuat sertifikat. Coba lagi nanti.')
  }
}

handler.help = ['sertiftolol <nama>', 'sertifikattolol <nama>']
handler.tags = ['maker']
handler.command = /^sertiftolol|sertifikattolol$/i
handler.limit = true

export default handler
