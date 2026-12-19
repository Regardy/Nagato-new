/*
fitur : InstaTiktok download
desk : support fb,ig,tiktok
*/

import { downloadVideo } from '../lib/local-downloader.js'

let handler = async (m, { conn, args, usedPrefix, command }) => {
  if (args.length < 2) return m.reply(`Contoh:\n${usedPrefix + command} tiktok https://vt.tiktok.com/ZSBKKk4HS/`)

  const platform = args[0].toLowerCase()
  const inputUrl = args[1]

  if (!['instagram', 'tiktok', 'facebook'].includes(platform))
    return m.reply('Platform tidak valid! Gunakan: instagram, tiktok, atau facebook')

  try {
    const { buffer } = await downloadVideo(inputUrl, 720)
    await conn.sendFile(m.chat, buffer, 'media.mp4', `✅ Berhasil download dari ${platform}`, m)
  } catch (e) {
    m.reply(`❌ Gagal: ${e.message || e}`)
  }
}

handler.help = ['dlit <platform> <url>']
handler.tags = ['downloader']
handler.command = /^dlit$/i
handler.limit = true

export default handler
