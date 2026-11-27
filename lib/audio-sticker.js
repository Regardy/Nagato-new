import { generateWAMessageFromContent, prepareWAMessageMedia, proto } from 'baileys'
import sharp from 'sharp'
import { addExif } from './sticker.js'
import { createRequire } from 'node:module'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { randomBytes } from 'node:crypto'

const execFileAsync = promisify(execFile)
const INPUT_FORMATS = 'mp3,wav,ogg,mp4,mov,matroska,webm,aac,flac'
const SAFE_INPUT = ['-protocol_whitelist', 'file,pipe', '-format_whitelist', INPUT_FORMATS]

// Reuse Baileys' own protobuf runtime, including when its dependency is nested.
const { Reader } = createRequire(import.meta.resolve('baileys'))('protobufjs/minimal.js')
const PATCHED = Symbol.for('nagato.audioSticker.proto.v1')
export const MAX_DURATION = 25
export const MAX_STICKER_BYTES = 880 * 1024
export const MAX_MEDIA_BYTES = 20 * 1024 * 1024

function validateBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw new Error('Media kosong atau tidak valid.')
  if (buffer.length > MAX_MEDIA_BYTES) throw new Error('Ukuran media maksimal 20 MB.')
}

export async function buildStickerWithExif(buffer, kind, packname, author, { signal } = {}) {
  validateBuffer(buffer)
  signal?.throwIfAborted()
  if (kind === 'video') {
    return withMediaFiles(buffer, 'mp4', signal, async (input, directory) => {
      const probe = await probeMedia(input, signal)
      const video = probe.streams?.find(stream => stream.codec_type === 'video')
      if (!video) throw new Error('Media ini bukan video yang valid.')
      const duration = Number(probe.format?.duration || video.duration)
      if (!Number.isFinite(duration) || duration <= 0) throw new Error('Durasi video tidak dapat dibaca.')
      // Allow only muxing/codec rounding, then always cut the output at 25s.
      if (duration > MAX_DURATION + 0.1) throw new Error('Durasi video maksimal 25 detik.')
      if (Number(video.width) * Number(video.height) > 32 * 1024 * 1024) throw new Error('Resolusi video terlalu besar.')
      const output = path.join(directory, 'sticker.webp')
      const parseRate = value => {
        const [numerator, denominator = '1'] = String(value || '').split('/')
        const rate = Number(numerator) / Number(denominator)
        return Number.isFinite(rate) && rate > 0 ? rate : null
      }
      const sourceFps = parseRate(video.avg_frame_rate) || parseRate(video.r_frame_rate)
      for (const [presetFps, size, quality] of [[30, 384, 52], [30, 320, 45], [24, 320, 40], [18, 320, 35], [15, 256, 30], [12, 256, 24]]) {
        // The fps filter can duplicate frames before the output's vfr mode runs.
        const fps = Math.min(presetFps, sourceFps || presetFps)
        await runTool('ffmpeg', [
          '-nostdin', '-hide_banner', '-loglevel', 'error', '-y', ...SAFE_INPUT, '-i', input,
          '-t', String(MAX_DURATION), '-vf', `fps=${fps},scale=${size}:${size}:force_original_aspect_ratio=decrease,format=rgba,pad=${size}:${size}:(ow-iw)/2:(oh-ih)/2:color=#00000000,setsar=1`,
          '-c:v', 'libwebp', '-lossless', '0', '-compression_level', '4', '-q:v', String(quality),
          '-loop', '0', '-preset', 'picture', '-an', '-fps_mode', 'vfr', output
        ], signal)
        const tagged = await addExif(await fs.readFile(output), packname, author, ['🔊'])
        if (tagged.length <= MAX_STICKER_BYTES) return tagged
      }
      throw new Error('Stiker animasi terlalu besar; gunakan video lebih pendek atau sederhana.')
    })
  }
  if (!['image', 'webp'].includes(kind)) throw new Error('Jenis media stiker tidak didukung.')
  const image = sharp(buffer, { animated: true, limitInputPixels: 64 * 1024 * 1024 })
  const metadata = await image.metadata()
  if ((metadata.delay || []).reduce((total, delay) => total + delay, 0) > MAX_DURATION * 1000) throw new Error('Durasi GIF/stiker animasi maksimal 25 detik.')
  const webp = await image
    .rotate()
    .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 82, effort: 6 })
    .toBuffer()
  signal?.throwIfAborted()
  const tagged = await addExif(webp, packname, author, ['🔊'])
  if (tagged.length > MAX_STICKER_BYTES) throw new Error('Stiker terlalu besar; gunakan media lebih sederhana.')
  return tagged
}

export function isWebpAnimated(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12 || buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WEBP') return false
  for (let offset = 12; offset + 8 <= buffer.length;) {
    const name = buffer.toString('ascii', offset, offset + 4)
    const size = buffer.readUInt32LE(offset + 4)
    if (offset + 8 + size > buffer.length) return false
    if (name === 'ANIM' || name === 'ANMF' || (name === 'VP8X' && size >= 10 && (buffer[offset + 8] & 2))) return true
    offset += 8 + size + (size % 2)
  }
  return false
}

async function withMediaFiles(buffer, ext, signal, run) {
  validateBuffer(buffer)
  signal?.throwIfAborted()
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'audio-sticker-'))
  try {
    const safeExt = /^(mp3|mp4|m4a|ogg|opus|wav|aac|flac|webm)$/.test(ext) ? ext : 'bin'
    const input = path.join(directory, `input.${safeExt}`)
    await fs.writeFile(input, buffer)
    return await run(input, directory)
  } finally { await fs.rm(directory, { recursive: true, force: true }) }
}

async function runTool(name, args, signal) {
  signal?.throwIfAborted()
  try {
    return await execFileAsync(name, args, { signal, timeout: 60_000, maxBuffer: 1024 * 1024, encoding: 'buffer' })
  } catch (error) {
    if (signal?.aborted) signal.throwIfAborted()
    const message = error.code === 'ENOENT'
      ? `${name} belum terpasang.`
      : `Gagal membaca/mengonversi media dengan ${name}; periksa format atau ukuran media.`
    const stderr = String(error.stderr || '').trim()
    throw Object.assign(new Error(`${message}${stderr ? `\n${stderr}` : ''}`, { cause: error }), { stderr })
  }
}

async function probeMedia(input, signal) {
  const { stdout } = await runTool('ffprobe', ['-v', 'error', ...SAFE_INPUT, '-show_streams', '-show_format', '-of', 'json', input], signal)
  return JSON.parse(stdout.toString('utf8'))
}

function waveformFromPcm(pcm) {
  const count = Math.floor(pcm.length / 2)
  const waveform = Buffer.alloc(64)
  for (let bin = 0; bin < waveform.length; bin++) {
    const start = Math.floor(bin * count / waveform.length)
    const end = Math.floor((bin + 1) * count / waveform.length)
    let peak = 0
    for (let sample = start; sample < end; sample++) peak = Math.max(peak, Math.abs(pcm.readInt16LE(sample * 2)))
    waveform[bin] = Math.min(100, Math.round(peak * 100 / 32768))
  }
  return waveform
}

export async function convertToOggOpus(buffer, ext = 'mp3', { signal } = {}) {
  return withMediaFiles(buffer, ext, signal, async (input, directory) => {
    const source = await probeMedia(input, signal)
    if (!source.streams?.some(stream => stream.codec_type === 'audio')) {
      throw Object.assign(new Error('Media ini tidak memiliki jalur audio.'), { code: 'NO_AUDIO_TRACK' })
    }
    const output = path.join(directory, 'audio.ogg')
    await runTool('ffmpeg', [
      '-nostdin', '-hide_banner', '-loglevel', 'error', '-y', ...SAFE_INPUT, '-i', input,
      '-map', '0:a:0', '-t', String(MAX_DURATION), '-vn',
      '-af', 'aresample=48000:async=1:first_pts=0', '-c:a', 'libopus', '-b:a', '48k',
      '-vbr', 'on', '-compression_level', '10', '-ac', '1', '-ar', '48000',
      '-application', 'audio', '-f', 'ogg', output
    ], signal)
    const oggBuffer = await fs.readFile(output)
    const probe = await probeMedia(output, signal)
    const realSeconds = Number(probe.format?.duration)
    if (oggBuffer.length < 200 || !Number.isFinite(realSeconds) || realSeconds <= 0) throw new Error('Jalur audio kosong atau tidak valid.')
    const { stdout: pcm } = await runTool('ffmpeg', [
      '-nostdin', '-hide_banner', '-loglevel', 'error', ...SAFE_INPUT, '-i', output,
      '-t', String(MAX_DURATION), '-ac', '1', '-ar', '8000', '-f', 's16le', 'pipe:1'
    ], signal)
    return { oggBuffer, realSeconds, waveform: waveformFromPcm(pcm) }
  })
}

export async function buildAudioMessageFromBuffer(conn, buffer, ext = 'mp3', fallbackSeconds = 0, options = {}) {
  const { signal } = options
  const { oggBuffer, realSeconds, waveform } = await convertToOggOpus(buffer, ext, options)
  signal?.throwIfAborted()
  const { audioMessage } = await prepareWAMessageMedia({
    audio: oggBuffer, mimetype: 'audio/ogg; codecs=opus', ptt: true,
    seconds: Math.max(1, Math.min(MAX_DURATION, Math.round(realSeconds))), waveform
  }, { upload: conn.waUploadToServer.bind(conn), mediaUploadTimeoutMs: 60_000 })
  signal?.throwIfAborted()
  return audioMessage
}

export async function sendCombinedAudioSticker(conn, chat, stickerBuffer, isAnimated, audioMessage, { signal, quoted } = {}) {
  validateBuffer(stickerBuffer)
  if (stickerBuffer.length > MAX_STICKER_BYTES) throw new Error('Ukuran stiker melewati batas audio sticker.')
  signal?.throwIfAborted()
  ensurePatched()
  // Animated metadata.height can include all frames; pageHeight is the canvas height.
  const metadata = await sharp(stickerBuffer, { animated: true }).metadata()
  const width = metadata.width
  const height = metadata.pageHeight || metadata.height
  const prepared = await prepareWAMessageMedia({
    sticker: stickerBuffer, mimetype: 'image/webp', isAnimated: Boolean(isAnimated), width, height
  }, { upload: conn.waUploadToServer.bind(conn), mediaUploadTimeoutMs: 60_000 })
  signal?.throwIfAborted()
  if (!prepared?.stickerMessage) throw new Error('Upload stiker gagal: data stickerMessage kosong.')
  audioMessage.mimetype = 'audio/ogg; codecs=opus'
  audioMessage.ptt = true
  prepared.stickerMessage.stickerSentTs = Date.now()
  if (isAnimated) {
    prepared.stickerMessage.isAnimated = true
    try {
      const { extractImageThumb } = await import('baileys')
      const thumb = await extractImageThumb(stickerBuffer, 64)
      if (thumb?.buffer) prepared.stickerMessage.pngThumbnail = thumb.buffer
    } catch {
      try {
        prepared.stickerMessage.pngThumbnail = await sharp(stickerBuffer, { animated: true, page: 0 })
          .resize(64, 64, { fit: 'contain' }).png().toBuffer()
      } catch {}
    }
  }
  prepared.stickerMessage.audioMessage = audioMessage
  const waMessage = generateWAMessageFromContent(chat, { stickerMessage: prepared.stickerMessage }, {
    userJid: conn.user?.id || conn.user?.jid,
    ...(quoted?.message && quoted?.key?.id ? { quoted } : {})
  })
  if (!waMessage?.key?.id || !waMessage.message?.stickerMessage) {
    throw new Error('Gagal membentuk pesan Audio Sticker untuk relay WhatsApp.')
  }
  signal?.throwIfAborted()
  return conn.relayMessage(chat, waMessage.message, { messageId: waMessage.key.id })
}

function extendProtoField(Type, name, field, Child) {
  if (Object.hasOwn(Type.prototype, name)) return
  const { encode, decode, fromObject, toObject } = Type
  Type.encode = function (message, writer) {
    const result = encode.call(this, message, writer)
    if (message[name] != null && Object.hasOwn(message, name)) {
      Child.encode(message[name], result.uint32((field << 3) | 2).fork()).ldelim()
    }
    return result
  }
  Type.fromObject = function (object) {
    const result = fromObject.call(this, object[name] != null ? { ...object } : object)
    if (object[name] != null) result[name] = Child.fromObject(object[name])
    return result
  }
  Type.toObject = function (message, options) {
    const result = toObject.call(this, message, options)
    if (message[name] != null) result[name] = Child.toObject(message[name], options)
    return result
  }
  Type.decode = function (input, length, endGroup) {
    const reader = input instanceof Reader ? input : Reader.create(input)
    const start = reader.pos
    const end = length == null ? reader.len : start + length
    const result = decode.call(this, reader, length, endGroup)
    const scan = Reader.create(reader.buf)
    scan.pos = start
    while (scan.pos < end) {
      const tag = scan.uint32()
      if (tag === endGroup) break
      if ((tag >>> 3) === field && (tag & 7) === 2) {
        const size = scan.uint32()
        if (scan.pos + size > end) throw new RangeError('Field audio sticker terpotong')
        result[name] = Child.decode(scan, size)
      } else scan.skipType(tag & 7)
    }
    return result
  }
}

// The supplied format adds audioMessage to StickerMessage. Patch only this field;
// do not alter prototypes of message instances or the encoding of normal media.
export function ensurePatched() {
  const Message = proto.Message
  if (Message[PATCHED]) return
  extendProtoField(Message.StickerMessage, 'audioMessage', 26, Message.AudioMessage)
  Object.defineProperty(Message, PATCHED, { value: true })
}
