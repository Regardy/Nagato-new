import assert from 'node:assert/strict'
import { test } from 'node:test'
import sharp from 'sharp'
import webp from 'node-webpmux'
import handler from '../plugins/sticker-sticker.js'
import { promises as fs } from 'node:fs'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import path from 'node:path'
import os from 'node:os'
import { buildStickerWithExif, isWebpAnimated } from '../lib/audio-sticker.js'
import { addExif, sticker, sticker4, sticker6 } from '../lib/sticker.js'

const png = await sharp({ create: { width: 64, height: 64, channels: 4, background: '#229977' } }).png().toBuffer()

test('EXIF rejects empty, PNG, RIFF/WAVE and misplaced WEBP with a clear error', async () => {
  for (const input of [Buffer.alloc(0), png, Buffer.from('RIFFxxxxWAVEpayload'), Buffer.from('garbage WEBP payload')]) {
    await assert.rejects(addExif(input, 'Pack', 'Author'), /WebP.*RIFF.*WEBP/)
  }
})

test('FFmpeg converters return WebP buffers, not converter objects', async () => {
  for (const convert of [sticker4, sticker6]) {
    const output = await convert(png)
    assert.ok(Buffer.isBuffer(output))
    const image = new webp.Image()
    await image.load(output)
    assert.equal(image.width, 512)
    assert.equal(image.height, 512)
  }
})

test('failed conversion rejects with FFmpeg stderr and never returns input bytes', async () => {
  const broken = png.subarray(0, 40)
  for (const convert of [sticker6, sticker]) {
    await assert.rejects(convert(broken), error => {
      assert.match(error.message, /FFmpeg.*WebP/)
      assert.ok(error.stderr?.length)
      assert.ok(error.cause)
      return true
    })
  }
})

test('audio sticker video failures expose tool stderr for diagnosis', async () => {
  await assert.rejects(buildStickerWithExif(Buffer.from('invalid video'), 'video', 'Pack', 'Author'), error => {
    assert.ok(error.stderr?.length)
    assert.ok(error.message.includes(error.stderr))
    return true
  })
})

test('PNG/JPEG/WebP/GIF/MP4 stay valid through conversion and EXIF', async () => {
  const raw = Buffer.concat([Buffer.alloc(32 * 32 * 3, 20), Buffer.alloc(32 * 32 * 3, 200)])
  const gif = await sharp(raw, { raw: { width: 32, height: 64, channels: 3, pageHeight: 32 } }).gif({ delay: [100, 150] }).toBuffer()
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'test-sticker-'))
  try {
    const file = path.join(dir, 'video.mp4')
    await promisify(execFile)('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=96x64:rate=10', '-t', '0.5', '-c:v', 'libx264', file])
    const fixtures = [png, await sharp(png).jpeg().toBuffer(), await sharp(png).webp().toBuffer(), gif, await fs.readFile(file)]
    for (const [index, input] of fixtures.entries()) {
      const output = await sticker(input, false, 'Pack', 'Author')
      const image = new webp.Image()
      await image.load(output)
      assert.equal(JSON.parse(image.exif.subarray(22))['sticker-pack-name'], 'Pack')
      if (index >= 3) assert.ok(isWebpAnimated(output), 'GIF/video must remain animated')
    }
    await assert.rejects(sticker(Buffer.alloc(0)), /kosong/)
    await assert.rejects(sticker(Buffer.from('OggS this is not a visual')), /gambar\/video/)
  } finally { await fs.rm(dir, { recursive: true, force: true }) }
})

test('PNG command sends WebP with EXIF without triggering a parser error', async () => {
  const errors = [], sent = [], replies = []
  const original = console.error
  console.error = (...args) => errors.push(args)
  try {
    await handler({ chat: 'offline@g.us', key: {}, msg: { mimetype: 'image/png' },
      download: async () => png, reply: async text => replies.push(text) }, {
      conn: { sendMessage: async () => {}, sendFile: async (...args) => sent.push(args) },
      args: ['Test pack|Test author'], usedPrefix: '.', command: 'sticker'
    })
  } finally { console.error = original }
  assert.deepEqual(replies, [])
  assert.equal(sent.length, 1)
  const image = new webp.Image()
  await image.load(sent[0][1])
  assert.equal(JSON.parse(image.exif.subarray(22))['sticker-pack-name'], 'Test pack')
  assert.deepEqual(errors, [], 'Normal PNG must not be sent to the WebP parser before conversion')
})
