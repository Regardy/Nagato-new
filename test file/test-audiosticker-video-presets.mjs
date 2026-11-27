import assert from 'node:assert/strict'
import { test } from 'node:test'
import { promises as fs } from 'node:fs'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import os from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { proto } from 'baileys'
import { buildStickerWithExif, sendCombinedAudioSticker, MAX_STICKER_BYTES } from '../lib/audio-sticker.js'
const exec = promisify(execFile)

for (const sourceFps of [10, 30, 60]) test(`video ${sourceFps} FPS caps at 30 without upsampling and relays actual dimensions`, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sticker-fps-test-'))
  try {
    const input = path.join(dir, 'input.mp4')
    await exec('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=size=160x90:rate=${sourceFps}`, '-t', '1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', input])
    const sticker = await buildStickerWithExif(await fs.readFile(input), 'video', 'FPS test', 'Offline')
    const meta = await sharp(sticker, { animated: true }).metadata()
    assert.ok(sticker.length <= MAX_STICKER_BYTES)
    assert.equal(meta.width, 384)
    assert.equal(meta.pageHeight, 384)
    const expectedFps = Math.min(sourceFps, 30)
    assert.equal(meta.pages, expectedFps)
    const durationMs = meta.delay.reduce((sum, delay) => sum + delay, 0)
    assert.ok(Math.abs(durationMs - 1000) <= 50)
    assert.ok(meta.delay.every(delay => Math.abs(delay - 1000 / expectedFps) <= 2))
    let relayed
    const conn = {
      user: { id: 'offline@s.whatsapp.net' },
      waUploadToServer: async () => ({ mediaUrl: 'https://offline.invalid/sticker', directPath: '/offline/sticker' }),
      relayMessage: async (_chat, payload) => { relayed = payload; return 'offline' }
    }
    await sendCombinedAudioSticker(conn, 'offline@s.whatsapp.net', sticker, true, proto.Message.AudioMessage.fromObject({ seconds: 1 }))
    assert.equal(relayed.stickerMessage.width, meta.width)
    assert.equal(relayed.stickerMessage.height, meta.pageHeight)
    console.log(JSON.stringify({ bytes: sticker.length, frames: meta.pages, frameDelayMs: meta.delay[0], width: meta.width, height: meta.pageHeight }))
  } finally { await fs.rm(dir, { recursive: true, force: true }) }
})
