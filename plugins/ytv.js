import yts from 'yt-search'
import fetch from 'node-fetch'
import { spawn } from 'child_process'
import * as fs from 'fs'
import path from 'path'
import { tmpdir } from 'os'

let handler = async (m, { conn, text, usedPrefix, command }) => {

   if (!text) throw `Contoh penggunaan:\n${usedPrefix + command} dj remix|360\n${usedPrefix + command} https://youtube.com/watch?v=xxxx|720`

   await m.reply(global.wait)

   let [query, resolusi] = text.split('|')
   resolusi = resolusi || '360'

   let url = query.trim()

   if (!/^https?:\/\//.test(url)) {
      let search = await yts(query)
      let vid = search.videos[0]
      if (!vid) throw 'Video tidak ditemukan, coba cari kata kunci lain!'
      url = vid.url
   }

   try {
      // 1. AMBIL URL RESPONS DARI NEXRAY
      let api = `https://api.nexray.web.id/downloader/ytmp4?url=${encodeURIComponent(url)}&resolusi=${resolusi}`
      let res = await fetch(api)
      let json = await res.json()

      if (!json.status || !json.result) {
         throw 'Gagal mengambil respons data dari server API Nexray.'
      }

      let data = json.result
      let downloadUrl = data.url

      if (!downloadUrl) throw 'Link URL video tidak ditemukan!'

      let caption = `🍉 *${data.title || 'YouTube Video'}*
🍓 Durasi: ${data.duration || '-'} detik
🍊 Resolusi: ${data.resolusi || resolusi}p
🍹 Nih videonya wok, selamat menonton~`

      // 2. PROSES CONVERT CODEC BIAR BISA DIPUTAR (ANTI VIDEO TIDAK TERSEDIA)
      // Kita suruh FFmpeg mendownload stream URL tersebut dan memaksa enkode videonya ke h.264 + aac kotak WhatsApp
      let convertedBuffer = await convertToWhatsappMp4(downloadUrl)

      // 3. SEND KE WHATSAPP USER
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

// ========================================================
// ⚙️ FFmpeg Stream Converter to Standard H.264 (TKJ Engine)
// ========================================================
function convertToWhatsappMp4(url) {
   return new Promise((resolve, reject) => {
      const tempDir = tmpdir()
      const outputPath = path.join(tempDir, `stream_out_${Date.now()}.mp4`)

      // Parameter sakti FFmpeg untuk memaksa codec h264 yuv420p (Standar mutlak WhatsApp)
      const args = [
         '-i', url,                // Ambil input langsung dari network stream URL API
         '-c:v', 'libx264',        // Paksa codec video ke H.264
         '-pix_fmt', 'yuv420p',    // Atur pixel format standar Android/iOS
         '-c:a', 'aac',            // Paksa codec audio ke AAC
         '-b:a', '128k',           // Bitrate audio standar
         '-movflags', '+faststart',// Membantu video agar bisa langsung di-play sebelum kelar ke-download semua di WA
         '-y',
         outputPath
      ]

      const ffmpeg = spawn('ffmpeg', args)

      ffmpeg.on('close', (code) => {
         try {
            if (code === 0 && fs.existsSync(outputPath)) {
               const buffer = fs.readFileSync(outputPath)
               fs.unlinkSync(outputPath) // Hapus file sampah di /tmp
               resolve(buffer)
            } else {
               if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath)
               reject('FFmpeg gagal merestrukturisasi codec video.')
            }
         } catch (e) {
            reject(e)
         }
      })

      ffmpeg.on('error', (err) => {
         if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath)
         reject(err)
      })
   })
}