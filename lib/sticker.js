import { dirname } from 'path'
import { fileURLToPath } from 'url'
import * as fs from 'fs'
import * as path from 'path'
import * as  crypto from 'crypto'
import { execFile, spawn } from 'child_process'
import { promisify } from 'node:util'
import { tmpdir } from 'node:os'

const execFileAsync = promisify(execFile)
import uploadFile from './uploadFile.js'
import uploadImage from './uploadImage.js'
import { fileTypeFromBuffer } from 'file-type'
import webp from 'node-webpmux'
import fetch from 'node-fetch'

const __dirname = dirname(fileURLToPath(import.meta.url))
const tmp = path.join(__dirname, '../tmp')
/**
 * Image to Sticker
 * @param {Buffer} img Image Buffer
 * @param {String} url Image URL
 */
function sticker2(img, url) {
  return new Promise(async (resolve, reject) => {
    try {
      if (url) {
        let res = await fetch(url)
        if (res.status !== 200) throw await res.text()
        img = await res.buffer()
      }
      let inp = path.join(tmp, +new Date + '.jpeg')
      await fs.promises.writeFile(inp, img)
      let ff = spawn('ffmpeg', [
        '-y',
        '-i', inp,
        '-vf', 'scale=512:512:flags=lanczos:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000,setsar=1',
        '-f', 'png',
        '-'
      ])
      ff.on('error', reject)
      ff.on('close', async () => {
        await fs.promises.unlink(inp)
      })
      let bufs = []
      const [_spawnprocess, ..._spawnargs] = [...(module.exports.support.gm ? ['gm'] : module.exports.magick ? ['magick'] : []), 'convert', 'png:-', 'webp:-']
      let im = spawn(_spawnprocess, _spawnargs)
      im.on('error', e => conn.reply(m.chat, util.format(e), m))
      im.stdout.on('data', chunk => bufs.push(chunk))
      ff.stdout.pipe(im.stdin)
      im.on('exit', () => {
        resolve(Buffer.concat(bufs))
      })
    } catch (e) {
      reject(e)
    }
  })
}

async function canvas(code, type = 'png', quality = 0.92) {
  let res = await fetch('https://nurutomo.herokuapp.com/api/canvas?' + queryURL({
    type,
    quality
  }), {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain',
      'Content-Length': code.length
    },
    body: code
  })
  let image = await res.buffer()
  return image
}

function queryURL(queries) {
  return new URLSearchParams(Object.entries(queries))
}

/**
 * Image to Sticker
 * @param {Buffer} img Image Buffer
 * @param {String} url Image URL
 */
async function sticker1(img, url) {
  url = url ? url : await uploadImage(img)
  let {
    mime
  } = url ? { mime: 'image/jpeg' } : await fileTypeFromBuffer(img)
  let sc = `let im = await loadImg('data:${mime};base64,'+(await window.loadToDataURI('${url}')))
c.width = c.height = 512
let max = Math.max(im.width, im.height)
let w = 512 * im.width / max
let h = 512 * im.height / max
ctx.drawImage(im, 256 - w / 2, 256 - h / 2, w, h)
`
  return await canvas(sc, 'webp')
}

/**
 * Image/Video to Sticker
 * @param {Buffer} img Image/Video Buffer
 * @param {String} url Image/Video URL
 * @param {String} packname EXIF Packname
 * @param {String} author EXIF Author
 */
async function sticker3(img, url, packname, author) {
  url = url ? url : await uploadFile(img)
  let res = await fetch('https://api.xteam.xyz/sticker/wm?' + new URLSearchParams(Object.entries({
    url,
    packname,
    author
  })))
  return await res.buffer()
}

/**
 * Image to Sticker
 * @param {Buffer} img Image/Video Buffer
 * @param {String} url Image/Video URL
 */
async function sticker4(img, url) {
  return sticker6(img, url)
}

async function sticker5(img, url, packname, author, categories = [''], extra = {}) {
  const { Sticker } = await import('wa-sticker-formatter')
  const stickerMetadata = {
    type: 'default',
    pack: packname,
    author,
    categories,
    ...extra
  }
  return (new Sticker(img ? img : url, stickerMetadata)).toBuffer()
}

/**
 * Convert visual media locally using FFmpeg; reject with stderr on failure.
 * @param {string} img 
 * @param {string} url 
 */
async function sticker6(img, url) {
  if (url) {
    const res = await fetch(url)
    if (!res.ok) throw new Error(`Unduhan media gagal (HTTP ${res.status})`)
    img = await res.buffer()
  }
  if (!Buffer.isBuffer(img) || !img.length) throw new TypeError('Media kosong atau bukan Buffer.')
  let type
  try { type = await fileTypeFromBuffer(img) }
  catch (error) { throw new TypeError('Stiker membutuhkan gambar/video valid; header media rusak.', { cause: error }) }
  if (!type || !/^(image|video)\//.test(type.mime)) {
    throw new TypeError('Stiker membutuhkan gambar/video; audio harus diproses terpisah.')
  }
  const directory = await fs.promises.mkdtemp(path.join(tmpdir(), 'sticker-'))
  try {
    const input = path.join(directory, `input.${type.ext}`)
    const output = path.join(directory, 'output.webp')
    await fs.promises.writeFile(input, img)
    try {
      await execFileAsync('ffmpeg', [
        '-nostdin', '-hide_banner', '-loglevel', 'error', '-y',
        '-protocol_whitelist', 'file,pipe',
        '-format_whitelist', 'image2,png_pipe,jpeg_pipe,webp_pipe,gif,mov,matroska,webm,avi',
        '-i', input, '-map', '0:v:0', '-an', '-t', '10',
        '-vf', 'fps=15,scale=512:512:flags=lanczos:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000,setsar=1',
        '-c:v', 'libwebp', '-q:v', '80', '-loop', '0', '-f', 'webp', output
      ], { timeout: 60_000, maxBuffer: 1024 * 1024 })
    } catch (error) {
      const stderr = String(error.stderr || '').trim()
      throw Object.assign(new Error(`FFmpeg gagal membuat WebP (${error.code ?? 'unknown'}): ${stderr || error.message}`, { cause: error }), { stderr })
    }
    const result = await fs.promises.readFile(output)
    if (!isWebp(result)) throw new Error('FFmpeg tidak menghasilkan WebP valid (RIFF....WEBP).')
    return result
  } finally {
    await fs.promises.rm(directory, { recursive: true, force: true })
  }
}
/**
 * Add WhatsApp JSON Exif Metadata
 * Taken from https://github.com/pedroslopez/whatsapp-web.js/pull/527/files
 * @param {Buffer} webpSticker 
 * @param {String} packname 
 * @param {String} author 
 * @param {String} categories 
 * @param {Object} extra 
 * @returns 
 */
function isWebp(buffer) {
  return Buffer.isBuffer(buffer) && buffer.length >= 20 &&
    buffer.toString('latin1', 0, 4) === 'RIFF' &&
    buffer.toString('latin1', 8, 12) === 'WEBP' &&
    buffer.readUInt32LE(4) + 8 === buffer.length
}

async function addExif(webpSticker, packname, author, categories = [''], extra = {}) {
  if (!isWebp(webpSticker)) {
    throw new TypeError('addExif membutuhkan Buffer WebP valid dengan header RIFF....WEBP dan ukuran RIFF yang sesuai.')
  }
  const img = new webp.Image();
  const stickerPackId = crypto.randomBytes(32).toString('hex');
  const json = { 'sticker-pack-id': stickerPackId, 'sticker-pack-name': packname, 'sticker-pack-publisher': author, 'emojis': categories, ...extra };
  let exifAttr = Buffer.from([0x49, 0x49, 0x2A, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00]);
  let jsonBuffer = Buffer.from(JSON.stringify(json), 'utf8');
  let exif = Buffer.concat([exifAttr, jsonBuffer]);
  exif.writeUIntLE(jsonBuffer.length, 14, 4);
  await img.load(webpSticker)
  img.exif = exif
  return await img.save(null)
}

/**
 * Image/Video to Sticker
 * @param {Buffer} img Image/Video Buffer
 * @param {String} url Image/Video URL
 * @param {...String} 
*/
async function sticker(img, url, ...args) {
  // Local conversion is deterministic: never turn an HTTP error body or a
  // conversion exception into a successful sticker result.
  const stiker = isWebp(img) ? img
    : (global.support || support).ffmpeg
      ? await sticker6(img, url)
      : await sticker5(img, url, ...args)
  return addExif(stiker, ...args)
}

const support = {
  ffmpeg: true,
  ffprobe: true,
  ffmpegWebp: true,
  convert: true,
  magick: false,
  gm: false,
  find: false
}

export {
  sticker,
  sticker1,
  sticker2,
  sticker3,
  sticker4,
  sticker5,
  sticker6,
  addExif,
  isWebp,
  support
}