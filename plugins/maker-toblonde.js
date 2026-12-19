import sharp from 'sharp'

let handler = async (m, { conn }) => {
  await m.react('✨')

  let q = m.quoted
  if (!q) {
    return conn.sendMessage(
      m.chat,
      { text: 'ℹ️ Cara pakai:\nReply gambar lalu ketik *.toblonde*' },
      { quoted: m }
    )
  }

  let mime = (q.msg || q).mimetype || ''
  if (!mime.startsWith('image/')) {
    return conn.sendMessage(
      m.chat,
      { text: 'ℹ️ Cara pakai:\nReply gambar lalu ketik *.toblonde*' },
      { quoted: m }
    )
  }

  let buffer = await q.download().catch(() => null)
  if (!buffer) return m.reply('❌ Gagal mengunduh gambar.')

  try {
    const resultBuffer = await sharp(buffer)
      .rotate()
      .recomb([
        [1.12, 0.06, 0.0],
        [0.05, 1.08, 0.0],
        [0.0, 0.02, 0.78]
      ])
      .modulate({ brightness: 1.08, saturation: 0.9 })
      .jpeg({ quality: 92 })
      .toBuffer()

    await conn.sendMessage(
      m.chat,
      {
        image: resultBuffer,
        caption: '✨ To Blonde'
      },
      { quoted: m }
    )
  } catch (e) {
    console.error(e)
    await conn.sendMessage(
      m.chat,
      { text: '❌ Gagal memproses gambar' },
      { quoted: m }
    )
  }
}

handler.help = ['toblonde']
handler.tags = ['maker']
handler.command = /^toblonde$/i
handler.limit = true

export default handler
