// Self-check alur plugin audio sticker tanpa koneksi WhatsApp.
// Jalankan: node "test file/test-audiosticker.mjs"
import assert from 'node:assert/strict'
import { existsSync, promises as fs, unwatchFile, mkdirSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import sharp from 'sharp'
import { proto } from 'baileys'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import path from 'node:path'
import os from 'node:os'

const execFileAsync = promisify(execFile)
let fixturePromise
const fixtures = () => fixturePromise ||= (async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'test-audiosticker-fixtures-'))
  try {
    const wav = path.join(dir, 'audio.wav')
    const video = path.join(dir, 'video.mp4')
    const silent = path.join(dir, 'silent.mp4')
    await execFileAsync('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=650', '-t', '0.5', wav])
    await execFileAsync('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=96x64:rate=10', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '0.6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', video])
    await execFileAsync('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=96x64:rate=10', '-t', '0.6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', silent])
    return { audio: await fs.readFile(wav), video: await fs.readFile(video), silent: await fs.readFile(silent) }
  } finally { await fs.rm(dir, { recursive: true, force: true }) }
})()

const withExpectedError = async run => {
  const original = console.error
  const errors = []
  console.error = (...args) => errors.push(args)
  try { await run(); assert.ok(errors.length, 'Jalur error harus tercatat') }
  finally { console.error = original }
}

const imageInput = await sharp({ create: { width: 160, height: 90, channels: 4, background: '#29a099' } }).png().toBuffer()
const createConn = () => {
  const conn = { replies: [], reactions: [], relays: [], uploads: [],
    reply: async (chat, text, quoted) => { conn.replies.push({ chat, text, quoted }); return { key: { id: 'reply' } } },
    sendMessage: async (chat, content, options) => {
      if (content.react) conn.reactions.push(content.react.text)
      if (content.text) conn.replies.push({ chat, text: content.text, quoted: options?.quoted })
      return { key: { id: 'sent' } }
    },
    waUploadToServer: async (file, options) => {
      conn.uploads.push({ bytes: await fs.readFile(file), type: options.mediaType })
      return { mediaUrl: `https://offline.invalid/${options.mediaType}`, directPath: `/offline/${options.mediaType}` }
    },
    relayMessage: async (chat, payload, options) => {
      conn.relays.push({ chat, payload: proto.Message.decode(proto.Message.encode(payload).finish()), options })
      return 'offline-relay'
    }
  }
  return conn
}
const message = (chat = 'session@s.whatsapp.net', sender = 'user@s.whatsapp.net', extra = {}) => ({
  chat, sender, fromMe: false, key: { id: 'user-message', remoteJid: chat, fromMe: false }, text: '', ...extra
})
const photo = (chat, sender, extra = {}) => message(chat, sender, {
  mtype: 'imageMessage', msg: { mimetype: 'image/png' }, download: async () => imageInput, ...extra
})

assert.ok(existsSync(new URL('../plugins/sticker-audiosticker.js', import.meta.url)), 'Plugin audio sticker belum dipasang')
const { default: handler, detectMediaInfo, downloadAudioUrl } = await import('../plugins/sticker-audiosticker.js')
let checks = 0
const check = async (name, run) => {
  await run()
  checks += 1
  console.log(`OK ${name}`)
}

await check('command, kategori menu, limit, dan bantuan memakai pola bot', async () => {
  for (const command of ['audiosticker', 'stikeraudio', 'stickeraudio', 'figurinhasom', 'saudio']) {
    assert.ok(handler.command.test(command), `Alias ${command} harus dikenali`)
  }
  assert.ok(!handler.command.test('audiostickerlain'))
  assert.deepEqual(handler.tags, ['sticker'])
  assert.equal(handler.limit, 1)
  assert.deepEqual(handler.help, ['audiosticker [pack|author]'])
  const replies = []
  const conn = { reply: async (chat, text, quoted) => replies.push({ chat, text, quoted }) }
  const m = { chat: 'help@s.whatsapp.net', sender: 'help@s.whatsapp.net', text: '!audiosticker' }
  await handler(m, { conn, usedPrefix: '!', command: 'audiosticker', text: '' })
  assert.equal(replies.length, 1)
  assert.equal(replies[0].chat, m.chat)
  assert.equal(replies[0].quoted, m)
  assert.match(replies[0].text, /!audiosticker/)
  assert.match(replies[0].text, /25/)
  assert.match(replies[0].text, /60/)
})

await check('foto membuka sesi 60 detik, custom pack, dan batal membersihkan sesi', async () => {
  const conn = createConn()
  const m = photo()
  await handler(m, { conn, usedPrefix: '.', command: 'audiosticker', text: 'Pack sendiri|Author sendiri' })
  assert.ok(conn.audioStickerSessions instanceof Map, 'Penyimpanan sesi belum tersedia')
  assert.equal(conn.audioStickerSessions.size, 1)
  const session = [...conn.audioStickerSessions.values()][0]
  assert.ok(Buffer.isBuffer(session.stickerBuffer))
  assert.equal(session.processing, false)
  assert.ok(session.expiresAt > Date.now() + 58_000 && session.expiresAt <= Date.now() + 60_000)
  assert.equal(session.packname, 'Pack sendiri')
  assert.equal(session.author, 'Author sendiri')
  assert.match(conn.replies.at(-1).text, /SESI AUDIO STICKER AKTIF/)
  assert.match(conn.replies.at(-1).text, /\.audiosticker batal/)
  await handler(message(), { conn, text: 'batal' })
  assert.equal(conn.audioStickerSessions.size, 0)
  assert.ok(session.controller.signal.aborted)
  assert.match(conn.replies.at(-1).text, /dibatalkan/)
})

await check('reply media + URL audio langsung mengirim satu audio sticker seperti referensi', async () => {
  const { audio } = await fixtures()
  const requests = []
  const conn = createConn()
  const quotedImage = {
    mtype: 'imageMessage', mimetype: 'image/png',
    messages: { imageMessage: { mimetype: 'image/png' } },
    download: async () => imageInput
  }
  await handler(message('reference@g.us', 'user@s.whatsapp.net', { quoted: quotedImage }), {
    conn, usedPrefix: '.', command: 'saudio', text: 'https://cdn.example.com/sound.wav',
    downloadAudioUrl: async url => { requests.push(url); return { buffer: audio, ext: 'wav' } }
  })
  assert.deepEqual(requests, ['https://cdn.example.com/sound.wav'], 'Audio URL dari argumen command harus diunduh')
  assert.equal(conn.relays.length, 1, 'Harus langsung merelay audio sticker, bukan hanya membuka sesi')
  assert.equal(conn.audioStickerSessions.size, 0)
  const sticker = conn.relays[0].payload.stickerMessage
  assert.equal(sticker.audioMessage.ptt, true)
  assert.equal(sticker.audioMessage.mimetype, 'audio/ogg; codecs=opus')
})

await check('audio URL hanya diunduh dari HTTPS publik, dibatasi, dan host DNS dipin saat request', async () => {
  let requestedUrl
  let requestOptions
  const audioBytes = Buffer.from('offline audio bytes')
  const downloaded = await downloadAudioUrl('https://cdn.example.com/sound.wav', {
    resolveHost: async (hostname, options) => {
      assert.equal(hostname, 'cdn.example.com')
      assert.deepEqual(options, { all: true, verbatim: true })
      return [{ address: '8.8.8.8', family: 4 }]
    },
    request: async (url, options) => {
      requestedUrl = url
      requestOptions = options
      return { data: audioBytes, headers: { 'content-type': 'audio/wav' } }
    }
  })
  assert.equal(requestedUrl, 'https://cdn.example.com/sound.wav')
  assert.equal(requestOptions.responseType, 'arraybuffer')
  assert.equal(requestOptions.maxRedirects, 0)
  assert.equal(requestOptions.maxContentLength, 20 * 1024 * 1024)
  let pinnedAddress
  requestOptions.httpsAgent.options.lookup('cdn.example.com', {}, (error, address, family) => {
    assert.equal(error, null)
    pinnedAddress = { address, family }
  })
  assert.deepEqual(pinnedAddress, { address: '8.8.8.8', family: 4 })
  assert.deepEqual(downloaded, { buffer: audioBytes, ext: 'wav' })
  await assert.rejects(downloadAudioUrl('https://127.0.0.1/audio.mp3'), /host publik/)
})

await check('audio lanjutan menggabungkan suara dan menutup sesi', async () => {
  const conn = createConn()
  const { audio } = await fixtures()
  await handler(photo(), { conn, text: '' })
  const input = message(undefined, undefined, { mtype: 'audioMessage', msg: { mimetype: 'audio/wav', seconds: 1 }, download: async () => audio })
  await handler(input, { conn, text: '', command: 'audiosticker' })
  assert.equal(conn.relays.length, 1, 'Audio lanjutan belum dikonsumsi')
  assert.equal(conn.audioStickerSessions.size, 0)
  const sticker = conn.relays[0].payload.stickerMessage
  assert.equal(sticker.isAnimated, false)
  assert.equal(sticker.audioMessage.seconds, 1)
  assert.deepEqual(conn.uploads.map(upload => upload.type), ['audio', 'sticker'])
})

await check('video bersuara langsung dikirim; hanya video tanpa audio membuka sesi', async () => {
  const { video, silent } = await fixtures()
  const input = message('video@s.whatsapp.net', undefined, { mtype: 'videoMessage', msg: { mimetype: 'video/mp4', seconds: 1 }, download: async () => video })
  const conn = createConn()
  await handler(input, { conn, text: '' })
  assert.equal(conn.relays.length, 1, 'Video belum otomatis menjadi stiker + suara')
  assert.equal(conn.audioStickerSessions.size, 0)
  assert.equal(conn.relays[0].payload.stickerMessage.isAnimated, true)
  const silentConn = createConn()
  const silentInput = { ...input, download: async () => silent }
  await handler(silentInput, { conn: silentConn, text: '' })
  assert.equal(silentConn.relays.length, 0)
  assert.equal(silentConn.audioStickerSessions.size, 1)
  assert.ok([...silentConn.audioStickerSessions.values()][0].isAnimated)
  await handler(message(input.chat), { conn: silentConn, text: 'batal' })
  const failedConn = createConn()
  failedConn.relayMessage = async () => { throw new Error('offline relay failure') }
  await withExpectedError(() => handler(input, { conn: failedConn, text: '' }))
  assert.equal(failedConn.audioStickerSessions.size, 0, 'Kegagalan relay bukan video tanpa audio')
  assert.match(failedConn.replies.at(-1).text, /offline relay failure/)
})

await check('foto reply audio dan audio reply foto dapat langsung digabung', async () => {
  const { audio } = await fixtures()
  const quotedAudio = { mtype: 'audioMessage', mimetype: 'audio/wav', seconds: 1, messages: { audioMessage: { mimetype: 'audio/wav', seconds: 1 } }, download: async () => audio }
  const conn = createConn()
  await handler(photo('paired@g.us', undefined, { quoted: quotedAudio }), { conn, text: 'Pasangan|Tes' })
  assert.equal(conn.relays.length, 1, 'Foto reply audio belum langsung digabung')
  assert.equal(conn.audioStickerSessions.size, 0)
  const reverse = createConn()
  await handler(message('reverse@g.us', undefined, { mtype: 'audioMessage', mimetype: 'audio/wav', download: async () => audio,
    quoted: { mimetype: 'image/png', mtype: 'imageMessage', messages: { imageMessage: { mimetype: 'image/png' } }, download: async () => imageInput }
  }), { conn: reverse, text: '' })
  assert.equal(reverse.relays.length, 1)
  const wrapped = { message: { ephemeralMessage: { message: { documentWithCaptionMessage: { message: { documentMessage: { mimetype: 'video/mp4', seconds: 4 } } } } } } }
  assert.equal(detectMediaInfo(wrapped).kind, 'video')
  assert.equal(detectMediaInfo(wrapped).dlType, 'document')
  assert.equal(detectMediaInfo({ message: { ptvMessage: { seconds: 4 } } }).kind, 'video')
  assert.equal(detectMediaInfo({ mtype: 'documentMessage', mimetype: 'audio/ogg' }).dlType, 'document')
})

await check('before menerima audio/video tanpa command dan mengabaikan pesan lain', async () => {
  assert.equal(typeof handler.before, 'function', 'Hook sesi otomatis belum tersedia')
  assert.equal(typeof handler.acceptsSessionInput, 'function')
  const { audio, video } = await fixtures()
  for (const kind of ['audio', 'video', 'quotedAudio']) {
    const conn = createConn()
    await handler(photo(), { conn, text: '' })
    const sound = { mtype: 'audioMessage', mimetype: 'audio/wav', download: async () => audio }
    const input = kind === 'quotedAudio' ? message(undefined, undefined, { quoted: sound })
      : message(undefined, undefined, { mtype: kind === 'video' ? 'videoMessage' : 'audioMessage', mimetype: kind === 'video' ? 'video/mp4' : 'audio/wav', download: async () => kind === 'video' ? video : audio })
    assert.equal(handler.acceptsSessionInput(input, { conn }), true)
    assert.equal(await handler.before(input, { conn, match: [null, /^\./] }), true)
    assert.equal(conn.relays.length, 1)
    assert.equal(conn.relays[0].payload.stickerMessage.isAnimated, false, 'Video lanjutan hanya menyumbangkan suara')
    assert.equal(conn.audioStickerSessions.size, 0)
  }
  const conn = createConn()
  await handler(photo(), { conn, text: '' })
  const sound = message(undefined, undefined, { mtype: 'audioMessage', mimetype: 'audio/wav', download: async () => audio })
  assert.equal(await handler.before({ ...sound, sender: 'lain@s.whatsapp.net' }, { conn }), false)
  assert.equal(await handler.before({ ...sound, chat: 'lain@g.us' }, { conn }), false)
  assert.equal(await handler.before({ ...sound, fromMe: true }, { conn }), false)
  assert.equal(await handler.before({ ...sound, isBaileys: true }, { conn }), false)
  assert.equal(await handler.before({ ...sound, text: '?audiosticker' }, { conn, match: [['?'], /^\?/] }), false)
  assert.equal(await handler.before(sound, { conn, userData: { banned: true } }), false)
  assert.equal(await handler.before(message(undefined, undefined, { text: 'halo', quoted: sound }), { conn }), false)
  assert.equal(conn.relays.length, 0)
  const session = [...conn.audioStickerSessions.values()][0]
  session.expiresAt = Date.now() - 1
  assert.equal(await handler.before(sound, { conn }), false)
  assert.equal(conn.audioStickerSessions.size, 0)
})

await check('filter chat pribadi hanya dibuka untuk media pada sesi milik pengirim', async () => {
  const previousFilename = global.__filename
  global.__filename = value => fileURLToPath(value)
  try {
    const dispatch = await import('../handler.js')
    assert.equal(typeof dispatch.allowPrivateChatMessage, 'function', 'Filter private chat belum mengenali sesi audio sticker')
    const conn = createConn()
    const { audio } = await fixtures()
    const previous = global.plugins
    global.plugins = { 'sticker-audiosticker.js': handler }
    try {
      const input = message(undefined, undefined, { mtype: 'audioMessage', mimetype: 'audio/wav', download: async () => audio })
      assert.equal(dispatch.allowPrivateChatMessage(input, conn, {}), false)
      await handler(photo(), { conn, text: '' })
      assert.equal(dispatch.allowPrivateChatMessage(input, conn, {}), true)
      assert.equal(dispatch.allowPrivateChatMessage(input, conn, { banned: true }), false)
      assert.equal(dispatch.allowPrivateChatMessage({ ...input, sender: 'lain@s.whatsapp.net' }, conn, {}), false)
      assert.equal(dispatch.allowPrivateChatMessage(message(undefined, undefined, { text: 'halo' }), conn, {}), false)
      assert.equal(dispatch.allowPrivateChatMessage(message(undefined, undefined, { text: '.' }), conn, {}), false)
      assert.equal(dispatch.allowPrivateChatMessage(message(undefined, undefined, { text: '.menu' }), conn, {}), true)
      assert.equal(dispatch.allowPrivateChatMessage(message(undefined, undefined, { isCommand: true, text: 'button' }), conn, {}), true)
      handler.disabled = true
      assert.equal(dispatch.allowPrivateChatMessage(input, conn, {}), false)
      delete handler.disabled
      await handler.before(input, { conn })
      assert.equal(dispatch.allowPrivateChatMessage(input, conn, {}), false)
    } finally { delete handler.disabled; global.plugins = previous }
  } finally {
    unwatchFile(fileURLToPath(new URL('../handler.js', import.meta.url)))
    if (previousFilename === undefined) delete global.__filename
    else global.__filename = previousFilename
  }
})

await check('batas video diperiksa sebelum mengunduh dan input gagal tidak meninggalkan sesi', async () => {
  const conn = createConn()
  let downloads = 0
  const input = message('limit@g.us', undefined, { mtype: 'videoMessage', msg: { mimetype: 'video/mp4', seconds: 26 }, download: async () => { downloads += 1; return (await fixtures()).video } })
  await handler(input, { conn, text: '' })
  assert.equal(downloads, 0, 'Video yang metadata-nya >25s harus ditolak sebelum download')
  assert.equal(conn.audioStickerSessions.size, 0)
  assert.match(conn.replies.at(-1).text, /25 detik/)
  await withExpectedError(() => handler(photo('invalid@g.us', undefined, { download: async () => Buffer.alloc(0) }), { conn, text: '' }))
  assert.equal(conn.audioStickerSessions.size, 0)
  let arbitraryDownloaded = false
  await withExpectedError(() => handler(photo('url@g.us', undefined, { msg: { mimetype: 'image/png', url: 'https://example.org/private' }, download: async () => { arbitraryDownloaded = true; return imageInput } }), { conn, text: '' }))
  assert.equal(arbitraryDownloaded, false)
  assert.equal(conn.audioStickerSessions.size, 0)
})

await check('sesi kedaluwarsa otomatis setelah 60 detik', async () => {
  const { mock } = await import('node:test')
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 })
  try {
    const conn = createConn()
    await handler(photo(), { conn, text: '' })
    assert.equal(conn.audioStickerSessions.size, 1)
    mock.timers.tick(60_001)
    await new Promise(setImmediate)
    assert.equal(conn.audioStickerSessions.size, 0)
    assert.match(conn.replies.at(-1).text, /Sesi Audio Sticker berakhir/)
  } finally { mock.timers.reset() }
})

await check('unduhan gagal dapat dicoba ulang tanpa mereset waktu sesi', async () => {
  const conn = createConn()
  const { audio } = await fixtures()
  await handler(photo(), { conn, text: '' })
  const session = [...conn.audioStickerSessions.values()][0]
  const expiresAt = session.expiresAt
  const bad = message(undefined, undefined, { mtype: 'audioMessage', mimetype: 'audio/wav', download: async () => Buffer.alloc(0) })
  await withExpectedError(() => handler.before(bad, { conn }))
  assert.equal(conn.audioStickerSessions.size, 1)
  assert.equal(session.processing, false)
  assert.equal(session.expiresAt, expiresAt)
  assert.match(conn.replies.at(-1).text, /Sesi masih aktif/)
  assert.equal(await handler.before({ ...bad, download: async () => audio }, { conn }), true)
  assert.equal(conn.audioStickerSessions.size, 0)
})

await check('batal tidak menghapus sesi pengganti dan input bersamaan tidak mengirim ganda', async () => {
  const conn = createConn()
  const { audio } = await fixtures()
  let release
  const pending = new Promise(resolve => { release = resolve })
  const building = handler(photo(undefined, undefined, { download: () => pending }), { conn, text: '' })
  await Promise.resolve()
  await handler(message(), { conn, text: 'batal' })
  await handler(photo(), { conn, text: 'Sesi baru|Tes' })
  const replacement = [...conn.audioStickerSessions.values()][0]
  await building
  release(imageInput)
  assert.equal(conn.audioStickerSessions.size, 1)
  assert.equal([...conn.audioStickerSessions.values()][0], replacement)
  assert.equal(replacement.packname, 'Sesi baru')
  const sound = message(undefined, undefined, { mtype: 'audioMessage', mimetype: 'audio/wav', download: async () => audio })
  const results = await Promise.all([handler.before(sound, { conn }), handler.before(sound, { conn })])
  assert.deepEqual(results, [true, false])
  assert.equal(conn.relays.length, 1)
  assert.equal(conn.audioStickerSessions.size, 0)
})

await check('sesi tetap ada saat plugin di-hot-reload', async () => {
  const conn = createConn()
  const { audio } = await fixtures()
  await handler(photo(), { conn, text: '' })
  const reloaded = (await import('../plugins/sticker-audiosticker.js?self-check-reload')).default
  assert.equal(await reloaded.before(message(undefined, undefined, { mtype: 'audioMessage', mimetype: 'audio/wav', download: async () => audio }), { conn }), true)
  assert.equal(conn.relays.length, 1)
  assert.equal(conn.audioStickerSessions.size, 0)
})

await check('inisialisasi entrypoint mempertahankan TMPDIR dan membuat default lokal', async () => {
  const { runInNewContext } = await import('node:vm')
  const source = await fs.readFile(new URL('../index.js', import.meta.url), 'utf8')
  const end = source.indexOf("import os from 'os'")
  assert.ok(end >= 0)
  // Execute the real initialization block, not index.js's live cluster/socket.
  const initialization = source.slice(0, end).replace(/^import .*$/gm, '').replace(/import\.meta\.url/g, 'entrypointURL')
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'test-audiosticker-startup-'))
  try {
    const entrypointURL = new URL('index.js', `file://${dir}/`).href
    const custom = path.join(dir, 'custom')
    const env = { TMPDIR: custom }
    runInNewContext(initialization, { process: { env }, mkdirSync, fileURLToPath, URL, entrypointURL })
    assert.equal(env.TMPDIR, custom, 'Entry point masih memaksa path container yang tidak ada')
    assert.equal(env.TMP, custom)
    assert.equal(env.TEMP, custom)
    assert.ok(existsSync(custom))
    const defaults = {}
    runInNewContext(initialization, { process: { env: defaults }, mkdirSync, fileURLToPath, URL, entrypointURL })
    assert.equal(defaults.TMPDIR, path.join(dir, 'tmp'))
    assert.ok(existsSync(defaults.TMPDIR))
  } finally { await fs.rm(dir, { recursive: true, force: true }) }
})

await check('loader asli main.js memuat plugin baru bersama plugin lama', async () => {
  const source = await fs.readFile(new URL('../main.js', import.meta.url), 'utf8')
  const body = source.match(/async function filesInit\(\) \{[\s\S]*?\n\}/)?.[0]
  const filter = source.match(/const pluginFilter = .*;/)?.[0]
  const configuredFolder = source.match(/const pluginFolder = global\.__dirname\(join\(__dirname, ['"](.+?)['"]\)\);/)?.[1]
  assert.ok(body && filter, 'Kontrak loader harus terbaca dari main.js')
  assert.ok(configuredFolder, 'Path plugin utama harus terbaca dari main.js')
  const projectRoot = path.dirname(fileURLToPath(new URL('../main.js', import.meta.url)))
  const actualPluginFolder = path.resolve(projectRoot, configuredFolder)
  assert.ok(existsSync(actualPluginFolder), `Folder plugin utama tidak ditemukan: ${actualPluginFolder}`)
  assert.ok(existsSync(path.join(actualPluginFolder, 'sticker-audiosticker.js')), 'Plugin audio sticker harus berada di folder yang benar-benar dipindai loader')
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'test-audiosticker-loader-'))
  const oldPlugins = global.plugins
  const oldFilename = global.__filename
  const oldConn = global.__audioStickerSmokeConn
  const errors = []
  try {
    global.__filename = value => value
    global.__audioStickerSmokeConn = { logger: { error: value => errors.push(value) } }
    const code = `import fs from 'node:fs'; import { join } from 'node:path';\nconst pluginFolder = ${JSON.stringify(dir)};\nconst conn = global.__audioStickerSmokeConn;\n${filter}\nexport ${body}`
    const loader = path.join(dir, 'loader.mjs')
    await fs.writeFile(loader, code)
    const { filesInit } = await import(pathToFileURL(loader).href)
    await fs.symlink(fileURLToPath(new URL('../plugins/sticker-wm.js', import.meta.url)), path.join(dir, 'baseline.js'))
    global.plugins = {}
    await filesInit()
    assert.deepEqual(errors, [], 'Plugin baseline harus dimuat tanpa error')
    assert.equal(Object.keys(global.plugins).length, 1)
    await fs.symlink(fileURLToPath(new URL('../plugins/sticker-audiosticker.js', import.meta.url)), path.join(dir, 'sticker-audiosticker.js'))
    global.plugins = {}
    await filesInit()
    assert.equal(Object.keys(global.plugins).length, 2)
    assert.equal(global.plugins['sticker-audiosticker.js'], handler)
    assert.deepEqual(errors, [])
  } finally {
    global.plugins = oldPlugins
    if (oldFilename === undefined) delete global.__filename; else global.__filename = oldFilename
    if (oldConn === undefined) delete global.__audioStickerSmokeConn; else global.__audioStickerSmokeConn = oldConn
    await fs.rm(dir, { recursive: true, force: true })
  }
})

console.log(`OK ${checks} skenario audio sticker lulus`)
