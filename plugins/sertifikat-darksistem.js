/*
Maker Sertifikat Dark Sistem
Type : Plugin ESM
*/

import { createCanvas, FONTS, fitText, roundRect } from '../lib/maker-utils.js'

let handler = async (m, { conn, text, usedPrefix, command }) => {
  if (!text) return m.reply(`Kirim perintah *${usedPrefix + command} [teks]*\n\nContoh: *${usedPrefix + command} Hilman*`)

  try {
    const width = 900
    const height = 640
    const canvas = createCanvas(width, height)
    const ctx = canvas.getContext('2d')

    const grad = ctx.createLinearGradient(0, 0, width, height)
    grad.addColorStop(0, '#09090f')
    grad.addColorStop(0.5, '#171723')
    grad.addColorStop(1, '#0b0b14')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, width, height)

    ctx.strokeStyle = '#c9a227'
    ctx.lineWidth = 5
    roundRect(ctx, 28, 28, width - 56, height - 56, 18)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(201,162,39,0.45)'
    ctx.lineWidth = 2
    roundRect(ctx, 44, 44, width - 88, height - 88, 12)
    ctx.stroke()

    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'

    ctx.fillStyle = '#c9a227'
    ctx.font = `bold 24px ${FONTS.bold}`
    ctx.fillText('DARK SISTEM PRESENTS', width / 2, 92)

    ctx.fillStyle = '#ffffff'
    ctx.font = `64px ${FONTS.black}`
    ctx.fillText('SERTIFIKAT', width / 2, 148)
    ctx.fillStyle = '#c9a227'
    ctx.font = `38px ${FONTS.black}`
    ctx.fillText('DARK SISTEM', width / 2, 224)

    ctx.fillStyle = '#d1d5db'
    ctx.font = `24px ${FONTS.regular}`
    ctx.fillText('Diberikan dengan bangga kepada:', width / 2, 300)

    const name = fitText(ctx, text, {
      maxWidth: width - 180,
      maxHeight: 110,
      maxSize: 60,
      minSize: 26,
      lineHeight: 1.1,
      family: FONTS.black,
      maxLines: 2
    })
    ctx.fillStyle = '#f8fafc'
    ctx.font = `${name.size}px ${FONTS.black}`
    let ny = 356
    for (const line of name.lines) {
      ctx.fillText(line, width / 2, ny)
      ny += name.lineHeight
    }

    ctx.strokeStyle = 'rgba(201,162,39,0.6)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(230, 480)
    ctx.lineTo(width - 230, 480)
    ctx.stroke()

    ctx.fillStyle = '#9ca3af'
    ctx.font = `20px ${FONTS.regular}`
    ctx.fillText('Atas dedikasi luar biasa dalam yapping & kegelapan tiada tara.', width / 2, 502)

    ctx.fillStyle = '#c9a227'
    ctx.font = `bold 20px ${FONTS.bold}`
    ctx.fillText(new Date().toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta' }), 210, 562)
    ctx.fillText('Dark Sistem', width - 210, 562)

    await conn.sendFile(m.chat, canvas.toBuffer('image/png'), 'srtdarksistem.png', `🗣️ Sertifikat Dark Sistem by *${text}*`, m)

  } catch (e) {
    console.error(e)
    m.reply('❌ Terjadi kesalahan saat membuat sertifikat.')
  }
}

handler.help = ['srtdarksistem <teks>']
handler.tags = ['maker']
handler.command = /^srtdarksistem$/i
handler.limit = true

export default handler
