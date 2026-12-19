import { createCanvas, FONTS, fitText, roundRect } from '../lib/maker-utils.js'

let handler = async (m, { conn, text }) => {
  let [name, quote] = text.split('|').map(v => v.trim())
  if (!name || !quote) {
    throw 'Penggunaan: .fakexnxx <nama> | <quote>\nContoh: .fakexnxx zenn | Hai nama saya zen.'
  }

  try {
    const width = 860
    const height = 540
    const canvas = createCanvas(width, height)
    const ctx = canvas.getContext('2d')

    ctx.fillStyle = '#09090b'
    ctx.fillRect(0, 0, width, height)

    ctx.fillStyle = '#f97316'
    ctx.fillRect(0, 0, width, 94)
    ctx.fillStyle = '#ffffff'
    ctx.font = `bold 46px ${FONTS.black}`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText('XNXX', 42, 49)
    ctx.fillStyle = 'rgba(0,0,0,0.55)'
    ctx.font = `bold 20px ${FONTS.bold}`
    ctx.fillText('FAKE QUOTE', 196, 52)

    ctx.fillStyle = '#18181b'
    roundRect(ctx, 38, 128, width - 76, 300, 18)
    ctx.fill()
    ctx.strokeStyle = '#f97316'
    ctx.lineWidth = 2
    roundRect(ctx, 38, 128, width - 76, 300, 18)
    ctx.stroke()

    const fitted = fitText(ctx, `"${quote}"`, {
      maxWidth: width - 140,
      maxHeight: 230,
      maxSize: 50,
      minSize: 24,
      lineHeight: 1.28,
      family: FONTS.bold
    })
    ctx.fillStyle = '#ffffff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    let y = 180
    for (const line of fitted.lines) {
      ctx.fillText(line, width / 2, y)
      y += fitted.lineHeight
    }

    ctx.fillStyle = '#a1a1aa'
    ctx.font = `24px ${FONTS.regular}`
    ctx.textAlign = 'left'
    ctx.fillText(`— ${name}`, 64, 462)
    ctx.fillStyle = '#ef4444'
    ctx.textAlign = 'right'
    ctx.fillText('❤️ 999 likes', width - 64, 462)

    await conn.sendMessage(m.chat, {
      image: canvas.toBuffer('image/png'),
      caption: `Selesai!\n\nNama: ${name}\nQuote: ${quote}`
    }, { quoted: m })
  } catch (e) {
    console.error(e)
    m.reply('Gagal membuat gambar.')
  }
}

handler.help = ['fakexnxx <nama> | <quote>']
handler.tags = ['maker']
handler.command = /^fakexnxx$/i

export default handler
