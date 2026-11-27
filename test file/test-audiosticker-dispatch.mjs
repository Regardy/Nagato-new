// Offline regressions: node --test "test file/test-audiosticker-dispatch.mjs"
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { test } from 'node:test'
import sharp from 'sharp'
import syntaxerror from 'syntax-error'
import audioSticker, { detectMediaInfo } from '../plugins/sticker-audiosticker.js'

const source = readFileSync(new URL('../handler.js', import.meta.url), 'utf8')
const gate = source.slice(source.indexOf('let chat = global.db.data.chats[m.chat]'), source.indexOf('const ___dirname ='))

test('plugin passes the actual hot-reload syntax-error parser', () => {
  const filename = 'sticker-audiosticker.js'
  const code = readFileSync(new URL('../plugins/sticker-audiosticker.js', import.meta.url))
  const error = syntaxerror(code, filename, { sourceType: 'module', allowAwaitOutsideFunction: true })
  assert.equal(error, undefined, error?.annotated)
})

test('admin-only gate permits dispatch and supports configured prefixes without ReferenceError', () => {
  for (const prefix of [/^\./, '.', ['!', /^\./], undefined, 42]) {
    const configured = { db: { data: { chats: { chat: { adminOnly: true } } } }, prefix }
    const evaluate = (text, extra = {}, conn = {}) => runInNewContext(
      `(function () { ${gate}; return 'dispatch' }).call(conn)`,
      { RegExp, global: configured, m: { chat: 'chat', isGroup: true, text, reply: () => 'blocked', ...extra }, conn, isAdmin: false, isOwner: false }
    )
    assert.equal(evaluate('halo'), 'dispatch')
    assert.equal(evaluate('.sa', { isGroup: false }), 'dispatch')
    assert.equal(evaluate('button', { isCommand: true }), 'blocked')
    assert.equal(evaluate('.sa'), prefix === undefined || prefix === 42 ? 'dispatch' : 'blocked')
    assert.equal(evaluate('!sa', {}, { prefix: '!' }), 'blocked')
  }
  const regex = /^\./g
  const configured = { db: { data: { chats: { chat: {} } } }, prefix: regex }
  for (let i = 0; i < 2; i++) {
    assert.equal(runInNewContext(`(function () { ${gate}; return isCmd }).call({})`, {
      RegExp, global: configured, m: { chat: 'chat', text: '.sa' }, isAdmin: false, isOwner: false
    }), true)
    assert.equal(regex.lastIndex, 0)
  }
})

test('smsg media fallback handles msg, root, empty containers, MIME and mtype', () => {
  for (const [mtype, mimetype, kind, dlType] of [
    ['imageMessage', 'image/jpeg', 'image', 'image'],
    ['videoMessage', 'video/mp4', 'video', 'video'],
    ['ptvMessage', '', 'video', 'video'],
    ['stickerMessage', 'image/webp', 'webp', 'sticker'],
    ['audioMessage', 'audio/ogg', 'audio', 'audio'],
    ['documentMessage', 'audio/ogg', 'audio', 'document']
  ]) {
    const msg = { mimetype, seconds: 3 }
    for (const node of [{ mtype, msg }, { mtype, ...msg }, { message: {}, mtype, msg }, { message: { conversation: 'ignored' }, mtype, msg }]) {
      const info = detectMediaInfo(node)
      assert.equal(info.kind, kind)
      assert.equal(info.dlType, dlType)
      assert.equal(info.seconds, 3)
      assert.equal(info.mediaObj, node.msg || node)
    }
    assert.equal(detectMediaInfo({ mtype }).kind, mtype === 'documentMessage' ? null : kind)
    if (mimetype) assert.equal(detectMediaInfo({ msg }).kind, kind)
  }
  assert.equal(detectMediaInfo(null).kind, null)
  const mediaObj = { mimetype: 'image/png' }
  const fallback = detectMediaInfo({ message: {}, messages: { imageMessage: mediaObj } })
  assert.equal(fallback.kind, 'image')
  assert.equal(fallback.mediaObj, mediaObj)
  assert.equal(detectMediaInfo({ msg: {}, mediaType: 'image/png' }).kind, 'image')
})

test('command without detectable media emits a concise diagnostic', async () => {
  const logs = []
  const debug = console.debug
  console.debug = (...args) => logs.push(args)
  try {
    await audioSticker({ chat: 'offline@g.us', sender: 'offline@s.whatsapp.net', text: '.sa', mtype: 'extendedTextMessage', mediaType: 'extendedTextMessage', quoted: { mtype: 'conversation' } }, {
      conn: { reply: async () => {} }, command: 'sa'
    })
  } finally { console.debug = debug }
  assert.equal(logs.length, 1)
  assert.match(logs[0][0], /AUDIOSTICKER.*media/i)
  assert.equal(logs[0][1].command, 'sa')
  assert.equal(logs[0][1].quotedType, 'conversation')
})

test('both reply-image commands open a session using smsg msg fallback', async () => {
  const image = await sharp({ create: { width: 32, height: 32, channels: 4, background: '#29a099' } }).png().toBuffer()
  for (const command of ['audiosticker', 'sa']) {
    assert.equal(audioSticker.command.test(command), true)
    const replies = []
    const conn = { reply: async (_chat, text) => replies.push(text) }
    const m = { chat: 'offline@g.us', sender: 'offline@s.whatsapp.net', text: `.${command}`,
      quoted: { message: {}, mtype: 'imageMessage', msg: { mimetype: 'image/png' }, download: async () => image } }
    try {
      await audioSticker(m, { conn, command, usedPrefix: '.', text: '' })
      assert.equal(conn.audioStickerSessions.size, 1)
      assert.match(replies.at(-1), /SESI AUDIO STICKER AKTIF/)
    } finally { await audioSticker(m, { conn, text: 'batal' }) }
  }
})
