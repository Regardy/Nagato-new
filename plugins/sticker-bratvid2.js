/*
• Plugins Brat Video
*/

import fs from 'fs'
import os from 'os'
import path from 'path'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { renderBratFrames } from '../lib/brat.js'

const execFileAsync = promisify(execFile)

const handler = async (m, { conn, text }) => {
  if (!text) {
    return conn.sendMessage(m.chat, {
      text: 'Contoh: .bratvid aku gppa kok:v'
    }, { quoted: m })
  }

  await conn.sendMessage(m.chat, {
    react: {
      text: '🎀',
      key: m.key
    }
  })

  let dir
  try {
    dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'bratvid-'))
    const frames = renderBratFrames(text, { frames: 6 })
    for (let i = 0; i < frames.length; i++) {
      await fs.promises.writeFile(path.join(dir, `frame_${i}.png`), frames[i])
    }

    const output = path.join(dir, 'bratvid.webp')
    await execFileAsync('ffmpeg', [
      '-y', '-framerate', '8',
      '-i', path.join(dir, 'frame_%d.png'),
      '-vf', 'scale=512:512:flags=lanczos',
      '-vcodec', 'libwebp', '-q:v', '70',
      '-loop', '0', '-an',
      output
    ], { timeout: 60000, maxBuffer: 1024 * 1024 })

    const stickerBuffer = await fs.promises.readFile(output)
    await conn.sendMessage(m.chat, {
      sticker: stickerBuffer
    }, { quoted: m })
  } catch (e) {
    console.error(e)
    await conn.sendMessage(m.chat, {
      text: 'Gagal membuat stiker bratvid. Coba lagi nanti.'
    }, { quoted: m })
  } finally {
    if (dir) await fs.promises.rm(dir, { recursive: true, force: true })
  }
}

handler.help = ['bratvid2 <text>']
handler.tags = ['sticker']
handler.command = /^bratvid2$/i
handler.limit = true

export default handler
