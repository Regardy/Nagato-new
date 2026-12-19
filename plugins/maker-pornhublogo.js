/*
📌 Nama Fitur: Pornhub Logo Generator
🏷️ Type : Plugin ESM
*/

import { createCanvas, FONTS, roundRect } from '../lib/maker-utils.js'

const handler = async (m, { conn, args, text, command }) => {
  if (!text || !text.includes('|')) {
    return m.reply(`Masukkan dua teks dipisah dengan "|"\nContoh: *.${command} Zenz|XD*`)
  }

  let [text1, text2] = text.split('|').map(t => t.trim())
  if (!text1 || !text2) return m.reply('Kedua teks harus diisi!')

  try {
    const width = 900
    const height = 320
    const canvas = createCanvas(width, height)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#000000'
    ctx.fillRect(0, 0, width, height)

    let fontSize = 120
    while (fontSize > 34) {
      ctx.font = `${fontSize}px ${FONTS.black}`
      const w1 = ctx.measureText(text1).width
      const w2 = ctx.measureText(text2).width + fontSize * 0.55
      if (w1 + w2 + 20 <= width - 80) break
      fontSize -= 4
    }

    ctx.font = `${fontSize}px ${FONTS.black}`
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    const w1 = ctx.measureText(text1).width
    const boxPad = fontSize * 0.28
    const w2 = ctx.measureText(text2).width
    const boxW = w2 + boxPad * 2
    const totalW = w1 + boxW
    const startX = (width - totalW) / 2
    const centerY = height / 2

    ctx.fillStyle = '#ffffff'
    ctx.fillText(text1, startX, centerY)

    const boxX = startX + w1
    const boxH = fontSize * 1.12
    ctx.fillStyle = '#ff9000'
    roundRect(ctx, boxX, centerY - boxH / 2, boxW, boxH, fontSize * 0.12)
    ctx.fill()

    ctx.fillStyle = '#000000'
    ctx.fillText(text2, boxX + boxPad, centerY)

    await conn.sendMessage(m.chat, {
      image: canvas.toBuffer('image/png'),
      caption: `✅ *Berhasil membuat logo*\n\n• *Text1:* ${text1}\n• *Text2:* ${text2}`
    }, { quoted: m })

  } catch (e) {
    m.reply('Terjadi kesalahan saat memproses permintaan.')
    console.error(e)
  }
}

handler.help = ['phlogo <text1>|<text2>']
handler.tags = ['maker']
handler.command = /^phlogo$/i

export default handler
