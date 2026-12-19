/*
`[Instagram audio]`
type : plugins esm
*/

import { downloadAudio } from '../lib/local-downloader.js'

let handler = async (m, { conn, args, usedPrefix, command }) => {
  if (!args[0]) return m.reply(`Example: ${usedPrefix + command} https://www.instagram.com/reels/audio/183824252336459/`)

  let url = args[0]
  if (!/^https?:\/\/(www\.)?instagram\.com\//.test(url)) return m.reply('URL Instagram tidak valid.')

  try {
    const { buffer } = await downloadAudio(url)

    await conn.sendMessage(m.chat, {
      audio: buffer,
      mimetype: 'audio/mpeg',
      fileName: 'instagram-audio.mp3',
      ptt: false
    }, { quoted: m })

  } catch (e) {
    console.log(e)
    m.reply('❌ Gagal download audio.\n' + (e.message || e))
  }
}

handler.help = ['instaaudio', 'igaudio']
handler.tags = ['downloader']
handler.command = /(instaaudio|igaudio|inastagramaudio)$/i
handler.limit = true

export default handler
