import { spawn } from 'child_process'
import * as fs from 'fs'
import path from 'path'
import { tmpdir } from 'os'
import { getInfo, downloadVideo } from '../lib/local-downloader.js'

let handler = async (m, { conn, text, usedPrefix, command }) => {
  if (!text) throw `Contoh penggunaan:\n${usedPrefix + command} dj remix|360\n${usedPrefix + command} https://youtube.com/watch?v=xxxx|720`

  await m.reply(global.wait || '⏳ Menunggu...')

  let [query, resolusi] = text.split('|')
  resolusi = resolusi || '360'

  try {
    const input = query.trim()
    const search = /^https?:\/\//.test(input) ? input : `ytsearch1:${input}`
    const info = await getInfo(search).catch(() => null)
    const url = /^https?:\/\//.test(info?.webpage_url || '') ? info.webpage_url : input

    if (!/^https?:\/\//.test(url)) throw 'Video tidak ditemukan, coba cari kata kunci lain!'

    const { buffer } = await downloadVideo(url, resolusi)
    let convertedBuffer = await convertToWhatsappMp4(buffer)

    let caption = `🍉 *${info?.title || 'YouTube Video'}*
🍓 Durasi: ${info?.duration || '-'} detik
🍊 Resolusi: ${resolusi}p
🍹 Nih videonya wok, selamat menonton~`

    await conn.sendMessage(m.chat, {
      video: convertedBuffer,
      mimetype: 'video/mp4',
      caption
    }, { quoted: m })

  } catch (e) {
    console.error('Error playvid:', e)
    m.reply(`❌ *Gagal memproses video!*\n\nDetail: ${e.message || e}`)
  }
}

handler.help = ['playvid', 'ytmp4']
handler.tags = ['downloader']
handler.command = /^(playvid|ytmp4)$/i
handler.limit = true

export default handler

function convertToWhatsappMp4(buffer) {
  return new Promise((resolve, reject) => {
    const dir = fs.mkdtempSync(path.join(tmpdir(), 'ytv-'))
    const inputPath = path.join(dir, 'input.mp4')
    const outputPath = path.join(dir, 'output.mp4')
    fs.writeFileSync(inputPath, buffer)

    const args = [
      '-i', inputPath,
      '-c:v', 'libx264',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-movflags', '+faststart',
      '-y',
      outputPath
    ]

    const ffmpeg = spawn('ffmpeg', args)

    ffmpeg.on('close', (code) => {
      try {
        if (code === 0 && fs.existsSync(outputPath)) {
          resolve(fs.readFileSync(outputPath))
        } else {
          reject(new Error('FFmpeg gagal merestrukturisasi codec video.'))
        }
      } catch (e) {
        reject(e)
      } finally {
        fs.rmSync(dir, { recursive: true, force: true })
      }
    })

    ffmpeg.on('error', (err) => {
      fs.rmSync(dir, { recursive: true, force: true })
      reject(err)
    })
  })
}
