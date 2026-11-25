// Media/protobuf self-check: memakai Baileys, sharp, ffmpeg, dan ffprobe asli.
// Hanya upload/relay WhatsApp yang diganti transport lokal.
import assert from 'node:assert/strict'
import { existsSync, promises as fs } from 'node:fs'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import path from 'node:path'
import os from 'node:os'
import { proto } from 'baileys'
const execFileAsync = promisify(execFile)

const ordinary = [
  { conversation: 'normal text' },
  { stickerMessage: { mimetype: 'image/webp', isAnimated: true, width: 512, height: 512 } },
  { audioMessage: { mimetype: 'audio/ogg; codecs=opus', ptt: true, seconds: 3 } },
  { deviceSentMessage: { destinationJid: '123@s.whatsapp.net', message: { conversation: 'nested' } } }
]
const ordinaryBytes = ordinary.map(message => Buffer.from(proto.Message.encode(message).finish()))
assert.ok(existsSync(new URL('./lib/audio-sticker.js', import.meta.url)), 'Lapisan media audio sticker belum tersedia')
const media = await import('./lib/audio-sticker.js')
let checks = 0
const check = async (name, run) => {
  await run()
  checks += 1
  console.log(`OK ${name}`)
}

await check('protobuf audio sticker roundtrip, nesting, dan pesan biasa tetap identik', async () => {
  await media.ensurePatched()
  const once = proto.Message.encode
  await media.ensurePatched()
  assert.equal(proto.Message.encode, once, 'Patch tidak boleh dipasang dua kali')
  const input = {
    audioStickerMessage: { message: { stickerMessage: {
      mimetype: 'image/webp', width: 512, height: 512, isAnimated: false,
      audioMessage: { mimetype: 'audio/ogg; codecs=opus', ptt: true, seconds: 3, waveform: Buffer.from([1, 2, 3]) }
    } } },
    messageContextInfo: { messageSecret: Buffer.alloc(32, 7) }
  }
  const before = JSON.stringify(input)
  const encoded = Buffer.from(proto.Message.encode(input).finish())
  assert.ok(encoded.includes(Buffer.from([0xb2, 0x08])), 'Field luar harus 134')
  assert.ok(encoded.includes(Buffer.from([0xd2, 0x01])), 'Field audio pada stiker harus 26')
  const decoded = proto.Message.decode(encoded)
  assert.equal(decoded.audioStickerMessage.message.stickerMessage.audioMessage.seconds, 3)
  assert.equal(decoded.audioStickerMessage.message.stickerMessage.audioMessage.ptt, true)
  assert.ok(!Object.hasOwn(decoded, 'stickerMessage'), 'Tidak ada stiker biasa ganda di root')
  assert.equal(decoded.messageContextInfo.messageSecret.length, 32)
  const copied = proto.Message.fromObject(proto.Message.toObject(decoded, { bytes: String }))
  assert.deepEqual(Buffer.from(proto.Message.encode(copied).finish()), encoded)
  const nested = { deviceSentMessage: { destinationJid: '123@s.whatsapp.net', message: input } }
  const nestedDecoded = proto.Message.decode(proto.Message.encode(nested).finish())
  assert.equal(nestedDecoded.deviceSentMessage.message.audioStickerMessage.message.stickerMessage.audioMessage.seconds, 3)
  assert.equal(JSON.stringify(input), before, 'Encoding/conversion tidak boleh mengubah input')
  for (let index = 0; index < ordinary.length; index++) {
    assert.deepEqual(Buffer.from(proto.Message.encode(ordinary[index]).finish()), ordinaryBytes[index])
  }
})

await check('gambar menjadi WebP 512x512 dengan pack dan author bot', async () => {
  assert.equal(typeof media.buildStickerWithExif, 'function', 'Konversi gambar belum tersedia')
  const sharp = (await import('sharp')).default
  const WebpImage = (await import('node-webpmux')).default.Image
  const input = await sharp({ create: { width: 240, height: 120, channels: 4, background: '#f16e41' } }).png().toBuffer()
  const output = await media.buildStickerWithExif(input, 'image', 'Pack tes', 'Author tes')
  const image = new WebpImage()
  await image.load(output)
  assert.equal(image.width, 512)
  assert.equal(image.height, 512)
  assert.ok(output.length <= media.MAX_STICKER_BYTES)
  const exif = JSON.parse(image.exif.subarray(22).toString('utf8'))
  assert.equal(exif['sticker-pack-name'], 'Pack tes')
  assert.equal(exif['sticker-pack-publisher'], 'Author tes')
})

await check('audio 27 detik dipotong menjadi Opus mono 48kHz dan metadata unggahan nyata', async () => {
  assert.equal(typeof media.convertToOggOpus, 'function', 'Transcoding audio belum tersedia')
  assert.equal(typeof media.buildAudioMessageFromBuffer, 'function')
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'test-audio-sticker-'))
  try {
    const inputFile = path.join(dir, 'long.mp3')
    await execFileAsync('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=700:sample_rate=44100', '-t', '27', '-ac', '2', '-c:a', 'libmp3lame', inputFile])
    const input = await fs.readFile(inputFile)
    const converted = await media.convertToOggOpus(input, 'mp3')
    const outputFile = path.join(dir, 'converted.ogg')
    await fs.writeFile(outputFile, converted.oggBuffer)
    const { stdout } = await execFileAsync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', outputFile])
    const probe = JSON.parse(stdout)
    assert.equal(probe.streams[0].codec_name, 'opus')
    assert.equal(probe.streams[0].sample_rate, '48000')
    assert.equal(probe.streams[0].channels, 1)
    assert.ok(Number(probe.format.duration) > 24.9 && Number(probe.format.duration) < 25.1)
    assert.ok(converted.realSeconds > 24.9 && converted.realSeconds < 25.1)
    assert.equal(converted.waveform.length, 64)
    assert.ok(converted.waveform.some(value => value > 0))
    const uploads = []
    const conn = { waUploadToServer: async function (file, options) {
      assert.equal(this, conn, 'Upload harus terikat pada socket bot')
      const encrypted = await fs.readFile(file)
      assert.ok(encrypted.length > 200)
      uploads.push({ file, options, encrypted })
      return { mediaUrl: 'https://offline.invalid/audio', directPath: '/offline/audio' }
    } }
    const audio = await media.buildAudioMessageFromBuffer(conn, input, 'mp3', 999)
    assert.equal(audio.seconds, 25)
    assert.equal(audio.ptt, true)
    assert.equal(audio.mimetype, 'audio/ogg; codecs=opus')
    assert.equal(audio.waveform.length, 64)
    assert.equal(audio.mediaKey.length, 32)
    assert.equal(uploads.length, 1)
    assert.equal(uploads[0].options.mediaType, 'audio')
    assert.ok(!existsSync(uploads[0].file), 'File encrypted upload harus dibersihkan')
  } finally { await fs.rm(dir, { recursive: true, force: true }) }
})

await check('video menjadi stiker animasi dan durasi file asli divalidasi', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'test-audio-sticker-video-'))
  try {
    const shortFile = path.join(dir, 'short.mp4')
    await execFileAsync('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=96x54:rate=12', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '1.2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', shortFile])
    const output = await media.buildStickerWithExif(await fs.readFile(shortFile), 'video', 'Video', 'Tes')
    assert.equal(typeof media.isWebpAnimated, 'function')
    assert.ok(media.isWebpAnimated(output))
    const WebpImage = (await import('node-webpmux')).default.Image
    const image = new WebpImage()
    await image.load(output)
    assert.equal(image.width, 512)
    assert.equal(image.height, 512)
    assert.ok(image.frames.length > 1)
    assert.ok(output.length <= media.MAX_STICKER_BYTES)
    const longFile = path.join(dir, 'long.mp4')
    await execFileAsync('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=64x64:r=1', '-t', '26', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', longFile])
    await assert.rejects(media.buildStickerWithExif(await fs.readFile(longFile), 'video', 'Video', 'Tes'), /25 detik/)
    await assert.rejects(media.convertToOggOpus(await fs.readFile(longFile), 'mp4'), error => error.code === 'NO_AUDIO_TRACK')
  } finally { await fs.rm(dir, { recursive: true, force: true }) }
})

await check('GIF dan WebP animasi tetap bergerak; relay mengirim satu paket media dengan audio', async () => {
  assert.equal(typeof media.sendCombinedAudioSticker, 'function', 'Relay audio sticker belum tersedia')
  const sharp = (await import('sharp')).default
  const WebpImage = (await import('node-webpmux')).default.Image
  const raw = Buffer.concat([Buffer.alloc(32 * 32 * 3, 30), Buffer.alloc(32 * 32 * 3, 200)])
  const gif = await sharp(raw, { raw: { width: 32, height: 64, channels: 3, pageHeight: 32 } }).gif({ delay: [100, 150], loop: 0 }).toBuffer()
  const sticker = await media.buildStickerWithExif(gif, 'image', 'GIF', 'Tes')
  assert.ok(media.isWebpAnimated(sticker))
  const repeated = await media.buildStickerWithExif(sticker, 'webp', 'WebP', 'Tes')
  const image = new WebpImage()
  await image.load(repeated)
  assert.ok(media.isWebpAnimated(repeated))
  assert.equal(image.frames.length, 2)
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'test-audio-sticker-relay-'))
  try {
    const wav = path.join(dir, 'sound.wav')
    await execFileAsync('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=880', '-t', '0.5', wav])
    const uploads = []
    const relays = []
    const conn = {
      waUploadToServer: async (file, options) => {
        uploads.push({ bytes: await fs.readFile(file), options })
        return { mediaUrl: `https://offline.invalid/${options.mediaType}`, directPath: `/offline/${options.mediaType}` }
      },
      relayMessage: async (chat, payload, options) => {
        relays.push({ chat, payload, options, wire: Buffer.from(proto.Message.encode(payload).finish()) })
        return 'offline-relay-id'
      }
    }
    const audio = await media.buildAudioMessageFromBuffer(conn, await fs.readFile(wav), 'wav')
    assert.equal(await media.sendCombinedAudioSticker(conn, 'test@g.us', repeated, true, audio), 'offline-relay-id')
    assert.deepEqual(uploads.map(upload => upload.options.mediaType), ['audio', 'sticker'])
    assert.equal(relays.length, 1)
    assert.equal(relays[0].chat, 'test@g.us')
    assert.deepEqual(relays[0].options.additionalAttributes, { type: 'media', mediatype: 'sticker' })
    const decoded = proto.Message.decode(relays[0].wire)
    const combined = decoded.audioStickerMessage.message.stickerMessage
    assert.equal(combined.isAnimated, true)
    assert.equal(combined.audioMessage.ptt, true)
    assert.equal(combined.audioMessage.seconds, 1)
    assert.equal(decoded.messageContextInfo.messageSecret.length, 32)
    assert.ok(!Object.hasOwn(relays[0].payload, 'stickerMessage'))
  } finally { await fs.rm(dir, { recursive: true, force: true }) }
})

await check('format berbahaya, media kosong/besar, kegagalan upload, dan pembatalan dibatasi', async () => {
  const before = new Set((await fs.readdir(os.tmpdir())).filter(name => name.startsWith('audio-sticker-')))
  await assert.rejects(media.convertToOggOpus(Buffer.alloc(0)), /kosong/)
  await assert.rejects(media.convertToOggOpus(Buffer.alloc(media.MAX_MEDIA_BYTES + 1)), /20 MB/)
  await assert.rejects(media.convertToOggOpus(Buffer.from('not an audio file')), /format/)
  const server = (await import('node:http')).createServer((request, response) => { hits += 1; response.end('blocked fixture') })
  let hits = 0
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  try {
    const playlist = Buffer.from(`#EXTM3U\n#EXT-X-TARGETDURATION:25\n#EXTINF:25,\nhttp://127.0.0.1:${server.address().port}/private.ts\n#EXT-X-ENDLIST\n`)
    await assert.rejects(media.convertToOggOpus(playlist, 'mp3'), /format/)
    assert.equal(hits, 0, 'FFmpeg/ffprobe tidak boleh mengambil URL dari playlist media')
  } finally { await new Promise(resolve => server.close(resolve)) }
  const sharp = (await import('sharp')).default
  const input = await sharp({ create: { width: 32, height: 32, channels: 4, background: '#222222' } }).png().toBuffer()
  await assert.rejects(media.buildStickerWithExif(input, 'image', 'x'.repeat(media.MAX_STICKER_BYTES), 'test'), /terlalu besar/)
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(media.buildStickerWithExif(input, 'image', 'Pack', 'Test', { signal: controller.signal }), error => error.name === 'AbortError')
  const sticker = await media.buildStickerWithExif(input, 'image', 'Pack', 'Test')
  let relays = 0
  const duringUpload = new AbortController()
  const conn = {
    waUploadToServer: async file => {
      assert.ok((await fs.readFile(file)).length)
      duringUpload.abort()
      return { mediaUrl: 'https://offline.invalid/sticker', directPath: '/offline/sticker' }
    },
    relayMessage: async () => { relays += 1 }
  }
  await assert.rejects(media.sendCombinedAudioSticker(conn, 'cancel@g.us', sticker, false, {}, { signal: duringUpload.signal }), error => error.name === 'AbortError')
  assert.equal(relays, 0)
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'test-audio-sticker-silence-'))
  try {
    const file = path.join(dir, 'silent.wav')
    await execFileAsync('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', '-t', '0.2', file])
    const silence = await fs.readFile(file)
    const converted = await media.convertToOggOpus(silence, 'wav')
    assert.ok(converted.waveform.every(value => value === 0), 'Waveform berasal dari sampel suara, bukan byte pseudo-random')
    let encryptedFile
    await assert.rejects(media.buildAudioMessageFromBuffer({ waUploadToServer: async file => { encryptedFile = file; throw new Error('offline upload rejected') } }, silence, 'wav'), /offline upload rejected/)
    assert.ok(!existsSync(encryptedFile))
  } finally { await fs.rm(dir, { recursive: true, force: true }) }
  const after = new Set((await fs.readdir(os.tmpdir())).filter(name => name.startsWith('audio-sticker-')))
  assert.deepEqual(after, before, 'Folder sementara tidak boleh tertinggal setelah error/abort')
})

console.log(`OK ${checks} skenario media/protobuf lulus`)
