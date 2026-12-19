import axios from 'axios'
import fs from 'fs'
import path from 'path'
import os from 'os'
import { exec } from 'child_process'
import { getInfo, downloadAudio } from '../lib/local-downloader.js'

let handler = async (m, { conn, text, command, usedPrefix, isOwner }) => {
  let tempInput, tempOutput
  try {
    if (!isOwner) return m.reply('Fitur ini hanya untuk bot owner!')
    if (!text) return m.reply(`Contoh:\n${usedPrefix}${command} judul lagu`)

    let idchannel = global.chId
    if (!idchannel) return m.reply('ID channel belum diatur di config.js!')

    let botname = global.botname || 'NAGATO - MD'

    await m.reply('✨ wait')

    const newsletterInfo = {
      newsletterJid: idchannel,
      serverMessageId: 100,
      newsletterName: botname
    }

    const search = `ytsearch1:${text}`
    const info = await getInfo(search).catch(() => null)
    const title = info?.title || text
    const thumbnail = info?.thumbnail || info?.thumbnails?.at(-1)?.url
    const youtubeUrl = /^https?:\/\//.test(info?.webpage_url || '') ? info.webpage_url : search

    const { buffer } = await downloadAudio(youtubeUrl)

    tempInput = path.join(os.tmpdir(), `${Date.now()}_input.mp3`)
    tempOutput = path.join(os.tmpdir(), `${Date.now()}_output.opus`)
    fs.writeFileSync(tempInput, buffer)

    await new Promise((resolve, reject) => {
      exec(
        `ffmpeg -y -i "${tempInput}" -map_metadata -1 -vn -ac 1 -ar 48000 -c:a libopus -b:a 64k "${tempOutput}"`,
        err => err ? reject(err) : resolve()
      )
    })

    let thumbnailBuffer = null
    try {
      if (thumbnail) {
        const thumbReq = await axios.get(thumbnail, {
          responseType: 'arraybuffer',
          timeout: 10000
        })
        thumbnailBuffer = Buffer.from(thumbReq.data)
      }
    } catch {}

    const audioData = fs.readFileSync(tempOutput)

    const messageData = {
      audio: audioData,
      mimetype: 'audio/ogg; codecs=opus',
      ptt: true
    }

    if (thumbnailBuffer) {
      messageData.contextInfo = {
        forwardingScore: 999,
        isForwarded: true,
        forwardedNewsletterMessageInfo: newsletterInfo
      }
    }

    await conn.sendMessage(idchannel, messageData)

    await m.reply(`Berhasil mengirim VN ke channel:\n${title}`)
  } catch (e) {
    console.error(e)
    m.reply('Terjadi kesalahan saat memproses permintaan.')
  } finally {
    if (tempInput && fs.existsSync(tempInput)) fs.unlinkSync(tempInput)
    if (tempOutput && fs.existsSync(tempOutput)) fs.unlinkSync(tempOutput)
  }
}

handler.help = ['playch <judul lagu>']
handler.tags = ['owner']
handler.command = /^(playch|playchannel)$/i
handler.owner = true

export default handler
