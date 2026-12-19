// plugins/ytaudio.js
import { downloadAudio } from '../lib/local-downloader.js'

let handler = async (m, { conn, args }) => {
  await m.react('🕒')

  const url = args[0]
  if (!url || !/^https?:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(url)) {
    return conn.reply(m.chat, "🔗 Kirim URL YouTube yang valid!", m)
  }

  try {
    const { buffer } = await downloadAudio(url)

    if (buffer.length > 50 * 1024 * 1024) {
      return conn.reply(m.chat, '📥 File terlalu besar untuk dikirim langsung.', m)
    }

    await conn.sendMessage(m.chat, {
      audio: buffer,
      mimetype: 'audio/mpeg',
      fileName: 'audio.mp3',
      ptt: false
    }, { quoted: m })

  } catch (e) {
    conn.reply(m.chat, "❌ Gagal ambil audio:\n" + (e.message || "Unknown error"), m)
  }
}

handler.help = ["yta <url>"]
handler.tags = ["downloader"]
handler.command = /^yta$/i
handler.limit = true

export default handler
