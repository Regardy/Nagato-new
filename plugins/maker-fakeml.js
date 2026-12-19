import { createCanvas, FONTS, drawAvatar, imageFromBuffer, fitText, roundRect } from '../lib/maker-utils.js'

let handler = async (m, { conn, text }) => {
  const q = m.quoted ? m.quoted : m
  const mime = (q.msg || q).mimetype || ''
  if (!mime.startsWith('image/')) return m.reply('Mana gambarnya')
  m.reply('Wait...')

  try {
    const mediaBuffer = await q.download()
    const userImage = await imageFromBuffer(mediaBuffer)
    if (!userImage) throw new Error('Gambar tidak valid')

    const width = 900
    const height = 1200
    const canvas = createCanvas(width, height)
    const ctx = canvas.getContext('2d')

    const grad = ctx.createLinearGradient(0, 0, width, height)
    grad.addColorStop(0, '#070b18')
    grad.addColorStop(0.5, '#111c44')
    grad.addColorStop(1, '#1e2a5a')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, width, height)

    ctx.fillStyle = 'rgba(250,204,21,0.08)'
    ctx.beginPath()
    ctx.arc(820, 150, 260, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.arc(80, 1050, 300, 0, Math.PI * 2)
    ctx.fill()

    ctx.strokeStyle = 'rgba(34,211,238,0.35)'
    ctx.lineWidth = 2
    for (let i = 0; i < 8; i++) {
      ctx.beginPath()
      ctx.moveTo(-100, 1100 - i * 30)
      ctx.lineTo(width + 100, 700 - i * 30)
      ctx.stroke()
    }

    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    ctx.fillStyle = '#facc15'
    ctx.font = `bold 30px ${FONTS.bold}`
    ctx.fillText('MOBILE LEGENDS', width / 2, 70)
    ctx.fillStyle = '#e0f2fe'
    ctx.font = `52px ${FONTS.black}`
    ctx.fillText('BANG BANG', width / 2, 112)

    // frame + avatar
    ctx.fillStyle = '#0f172a'
    ctx.beginPath()
    ctx.arc(width / 2, 430, 190, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#facc15'
    ctx.lineWidth = 12
    ctx.beginPath()
    ctx.arc(width / 2, 430, 180, 0, Math.PI * 2)
    ctx.stroke()
    drawAvatar(ctx, userImage, width / 2 - 158, 272, 316, 'P', '#1d4ed8')

    const nickname = (text || '').trim() || 'Player'
    const fitted = fitText(ctx, nickname, {
      maxWidth: width - 160,
      maxHeight: 120,
      maxSize: 64,
      minSize: 30,
      lineHeight: 1.1,
      family: FONTS.black,
      maxLines: 2
    })
    ctx.fillStyle = '#ffffff'
    ctx.font = `${fitted.size}px ${FONTS.black}`
    let ny = 650
    for (const line of fitted.lines) {
      ctx.fillText(line, width / 2, ny)
      ny += fitted.lineHeight
    }

    ctx.fillStyle = '#94a3b8'
    ctx.font = `24px ${FONTS.regular}`
    ctx.fillText('ID: 123456789 • Server: Indonesia', width / 2, 790)

    const stats = [
      ['WIN RATE', '99%'],
      ['MATCH', '9.999'],
      ['MVP', '9.998']
    ]
    stats.forEach(([label, value], i) => {
      const bw = 230
      const gap = 26
      const total = bw * 3 + gap * 2
      const x = (width - total) / 2 + i * (bw + gap)
      const y = 860
      ctx.fillStyle = 'rgba(15,23,42,0.82)'
      roundRect(ctx, x, y, bw, 130, 18)
      ctx.fill()
      ctx.strokeStyle = 'rgba(34,211,238,0.55)'
      ctx.lineWidth = 2
      roundRect(ctx, x, y, bw, 130, 18)
      ctx.stroke()
      ctx.fillStyle = '#67e8f9'
      ctx.font = `bold 20px ${FONTS.bold}`
      ctx.fillText(label, x + bw / 2, y + 26)
      ctx.fillStyle = '#ffffff'
      ctx.font = `44px ${FONTS.black}`
      ctx.fillText(value, x + bw / 2, y + 58)
    })

    ctx.fillStyle = '#cbd5e1'
    ctx.font = `22px ${FONTS.regular}`
    ctx.fillText('FAKEML • NAGATO - MD', width / 2, 1080)

    await conn.sendMessage(m.chat, { image: canvas.toBuffer('image/png'), caption: 'Done' }, { quoted: m })
  } catch (e) {
    m.reply(e.message)
  }
}

handler.help = ['fakeml <nickname>']
handler.tags = ['maker']
handler.command = /^fakeml$/i

export default handler
