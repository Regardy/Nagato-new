import fs from 'fs'
import os from 'os'
import path from 'path'
import { execFile } from 'child_process'
import { promisify } from 'util'

const execFileAsync = promisify(execFile)

let handler = async (m, { conn }) => {
 const q = m.quoted ? m.quoted : m
 const mime = (q.msg || q).mimetype || ''

 if (!/^(video|audio)\//.test(mime)) return m.reply('Mana Videonya Bambang_-')

 await m.reply('Wait...')
 let dir
 try {
  const buffer = await q.download()
  if (!buffer) throw new Error('Gagal mengunduh media')

  dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'tomp3-'))
  const input = path.join(dir, 'input.bin')
  const output = path.join(dir, 'audio.mp3')
  await fs.promises.writeFile(input, buffer)

  await execFileAsync('ffmpeg', [
   '-y', '-i', input,
   '-vn', '-c:a', 'libmp3lame', '-b:a', '192k',
   output
  ], { timeout: 120000, maxBuffer: 1024 * 1024 })

  const mp3 = await fs.promises.readFile(output)
  await conn.sendMessage(m.chat, {
   document: mp3,
   mimetype: 'audio/mpeg',
   fileName: 'audio.mp3'
  }, { quoted: m })
 } catch (e) {
  console.error(e)
  m.reply('❌ Gagal convert ke MP3.')
 } finally {
  if (dir) await fs.promises.rm(dir, { recursive: true, force: true })
 }
}

handler.help = ['tomp3']
handler.command = ['tomp3']
handler.tags = ['tools']
handler.limit = true

export default handler
