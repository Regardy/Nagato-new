import { createCanvas, FONTS, fitText } from '../lib/maker-utils.js'

const handler = async (m, { text, conn }) => {
  if (!text) throw 'Masukkan teks yang ingin diglitch, contoh: .pixelglitch mbappe';

  await conn.sendMessage(m.chat, { text: 'OTW bangg, sabar yaa...' }, { quoted: m });

  try {
    const width = 900
    const height = 540
    const canvas = createCanvas(width, height)
    const ctx = canvas.getContext('2d')

    ctx.fillStyle = '#05060a'
    ctx.fillRect(0, 0, width, height)

    for (let i = 0; i < 18; i++) {
      const y = Math.floor((i * 73 + 31) % height)
      ctx.fillStyle = i % 2 ? 'rgba(34,211,238,0.07)' : 'rgba(244,63,94,0.06)'
      ctx.fillRect(0, y, width, 3)
    }

    const fitted = fitText(ctx, text, {
      maxWidth: width - 100,
      maxHeight: 300,
      maxSize: 150,
      minSize: 34,
      lineHeight: 1.05,
      family: FONTS.black
    })

    const drawAt = (dx, dy, color, alpha = 1) => {
      ctx.save()
      ctx.globalAlpha = alpha
      ctx.fillStyle = color
      ctx.font = `${fitted.size}px ${FONTS.black}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      let y = height / 2 - (fitted.lines.length - 1) * fitted.lineHeight / 2 + dy
      for (const line of fitted.lines) {
        ctx.fillText(line, width / 2 + dx, y)
        y += fitted.lineHeight
      }
      ctx.restore()
    }

    drawAt(-8, -3, '#22d3ee', 0.85)
    drawAt(8, 3, '#f43f5e', 0.85)
    drawAt(-3, 2, '#a855f7', 0.5)
    drawAt(0, 0, '#ffffff')

    for (let i = 0; i < 28; i++) {
      const y = Math.floor((i * 97 + 43) % height)
      const h = 1 + (i % 4)
      ctx.fillStyle = i % 3 === 0 ? 'rgba(34,211,238,0.35)' : 'rgba(255,255,255,0.16)'
      ctx.fillRect((i * 53) % width - 40, y, 180 + (i % 5) * 60, h)
    }

    ctx.fillStyle = 'rgba(0,0,0,0.22)'
    for (let y = 0; y < height; y += 4) ctx.fillRect(0, y, width, 1)

    await conn.sendMessage(m.chat, {
      image: canvas.toBuffer('image/png'),
      caption: `Nohh Hasil untuk: ${text}`
    }, { quoted: m });

  } catch (err) {
    await conn.sendMessage(m.chat, { text: err.toString() }, { quoted: m });
  }
};

handler.help = ['pixelglitch <teks>'];
handler.tags = ['maker'];
handler.command = /^pixelglitch$/i;
handler.premium = false;
handler.limit = false;

export default handler;
