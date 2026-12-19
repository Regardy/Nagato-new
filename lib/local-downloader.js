import youtubedl from 'youtube-dl-exec'
import fs from 'fs'
import os from 'os'
import path from 'path'

const baseOptions = {
  noWarnings: true,
  noCheckCertificates: true,
  noPlaylist: true
}

async function pickOutput(dir, preferred) {
  if (fs.existsSync(preferred)) return preferred
  const files = (await fs.promises.readdir(dir)).filter(f => !f.startsWith('.') && !/\.(part|ytdl)$/.test(f))
  if (!files.length) throw new Error('File hasil download tidak ditemukan.')
  files.sort((a, b) => fs.statSync(path.join(dir, b)).size - fs.statSync(path.join(dir, a)).size)
  return path.join(dir, files[0])
}

async function withTempDir(fn) {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'nagato-dl-'))
  try {
    return await fn(dir)
  } finally {
    await fs.promises.rm(dir, { recursive: true, force: true })
  }
}

export async function getInfo(input) {
  const info = await youtubedl(input, { ...baseOptions, dumpSingleJson: true, skipDownload: true })
  return info?.entries?.[0] || info
}

export async function downloadAudio(input) {
  return withTempDir(async dir => {
    const output = path.join(dir, 'audio.mp3')
    await youtubedl(input, { ...baseOptions, extractAudio: true, audioFormat: 'mp3', output })
    const file = await pickOutput(dir, output)
    return { buffer: await fs.promises.readFile(file), filename: path.basename(file) }
  })
}

export async function downloadVideo(input, height = 360) {
  const max = Math.min(1080, Math.max(144, parseInt(height) || 360))
  const format = `bestvideo[height<=${max}][ext=mp4]+bestaudio[ext=m4a]/best[height<=${max}][ext=mp4]/best[height<=${max}]/best`
  return withTempDir(async dir => {
    const output = path.join(dir, 'video.mp4')
    await youtubedl(input, { ...baseOptions, format, mergeOutputFormat: 'mp4', output })
    const file = await pickOutput(dir, output)
    return { buffer: await fs.promises.readFile(file), filename: path.basename(file) }
  })
}
