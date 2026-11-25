/* Audio Sticker — adaptasi script Nimzz untuk NAGATO MD. */
import { downloadContentFromMessage, downloadMediaMessage } from 'baileys'
import pino from 'pino'
import { buildStickerWithExif, buildAudioMessageFromBuffer, sendCombinedAudioSticker, isWebpAnimated, MAX_DURATION, MAX_MEDIA_BYTES } from '../lib/audio-sticker.js'

export const SESSION_SECONDS = 60
const logger = pino({ level: 'silent' })
const sessionKey = m => `${m.chat}:${m.sender}`

function unwrap(raw) {
  let value = raw || {}
  for (let level = 0; level < 8; level++) {
    const next = value.ephemeralMessage?.message || value.viewOnceMessage?.message ||
      value.viewOnceMessageV2?.message || value.viewOnceMessageV2Extension?.message ||
      value.documentWithCaptionMessage?.message || value.editedMessage?.message
    if (!next) break
    value = next
  }
  return value
}

export function detectMediaInfo(node) {
  if (!node) return { kind: null }
  const container = unwrap(node.message || node.messages || node.fakeObj?.message || node.mediaMessage)
  const type = Object.keys(container).find(key => /^(image|video|ptv|sticker|audio|document)Message$/.test(key)) || node.mtype || node.mediaType || ''
  const mediaObj = container[type] || node.msg || node
  const mime = String(mediaObj?.mimetype || node.mimetype || '').toLowerCase()
  const seconds = Number(mediaObj?.seconds || node.seconds || 0)
  let kind = null
  if (/^video\//.test(mime) || /^(video|ptv)Message$/.test(type)) kind = 'video'
  else if (/webp/.test(mime) || type === 'stickerMessage') kind = 'webp'
  else if (/^image\//.test(mime) || type === 'imageMessage') kind = 'image'
  else if (/^(audio\/|application\/ogg)/.test(mime) || type === 'audioMessage') kind = 'audio'
  const dlType = type === 'documentMessage' ? 'document' : kind === 'webp' ? 'sticker' : kind
  return { kind, mime, seconds, mediaObj, dlType }
}

function checkedBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw new Error('Gagal mengunduh media.')
  if (buffer.length > MAX_MEDIA_BYTES) throw new Error('Ukuran media maksimal 20 MB.')
  return buffer
}

async function boundedDownload(run, signal) {
  signal?.throwIfAborted()
  let timer, onAbort
  const stop = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error('Unduhan media melewati batas waktu.')), 60_000)
    onAbort = () => reject(signal.reason)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
  try { return await Promise.race([Promise.resolve().then(run), stop]) }
  finally { clearTimeout(timer); signal?.removeEventListener('abort', onAbort) }
}

async function downloadBuffer(node, info, conn, signal) {
  signal?.throwIfAborted()
  const mediaObj = info.mediaObj
  if (Number(mediaObj?.fileLength || 0) > MAX_MEDIA_BYTES) throw new Error('Ukuran media maksimal 20 MB.')
  // Media comes from WhatsApp, not arbitrary user-supplied URLs.
  if (mediaObj?.url) {
    const url = new URL(mediaObj.url)
    if (url.protocol !== 'https:' || !/(^|\.)whatsapp\.(net|com)$/.test(url.hostname)) throw new Error('URL media bukan CDN WhatsApp.')
  }
  let lastError
  if (mediaObj?.mediaKey && (mediaObj.directPath || mediaObj.url) && info.dlType) {
    try {
      const stream = await downloadContentFromMessage(mediaObj, info.dlType, { options: { signal, timeout: 60_000 } })
      const chunks = []
      let size = 0
      try {
        for await (const chunk of stream) {
          signal?.throwIfAborted()
          size += chunk.length
          if (size > MAX_MEDIA_BYTES) throw Object.assign(new Error('Ukuran media maksimal 20 MB.'), { code: 'MEDIA_TOO_LARGE' })
          chunks.push(chunk)
        }
      } finally { stream.destroy?.() }
      return checkedBuffer(Buffer.concat(chunks))
    } catch (error) {
      if (signal?.aborted || error.code === 'MEDIA_TOO_LARGE') throw error
      lastError = error
    }
  }
  if (typeof node?.download === 'function') {
    return checkedBuffer(await boundedDownload(() => node.download(), signal))
  }
  const raw = node?.fakeObj || (node?.key && node?.message ? node : null)
  if (raw) {
    return checkedBuffer(await downloadMediaMessage(raw, 'buffer', { options: { signal, timeout: 60_000 } }, {
      logger, reuploadRequest: conn.updateMediaMessage?.bind(conn)
    }))
  }
  throw new Error('Gagal mengunduh media. Coba kirim ulang file.', { cause: lastError })
}

function clearSession(conn, key, session = conn.audioStickerSessions?.get(key)) {
  if (!session || conn.audioStickerSessions?.get(key) !== session) return
  clearTimeout(session.timer)
  conn.audioStickerSessions.delete(key)
  session.controller.abort()
}

function context(m, extra, self) {
  const conn = extra.conn || extra.sock || m.conn || self
  if (!conn) throw new Error('Socket bot belum tersedia.')
  const send = text => typeof extra.reply === 'function' ? extra.reply(text)
    : typeof conn.reply === 'function' ? conn.reply(m.chat, text, m)
      : conn.sendMessage(m.chat, { text }, { quoted: m })
  const react = async text => {
    if (typeof conn.sendMessage === 'function' && m.key) await conn.sendMessage(m.chat, { react: { text, key: m.key } }).catch(() => {})
  }
  return { conn, send, react }
}

function armSession(conn, m, session) {
  clearTimeout(session.timer)
  session.timer = setTimeout(() => {
    if (conn.audioStickerSessions?.get(sessionKey(m)) !== session || session.processing) return
    clearSession(conn, sessionKey(m), session)
    const { send } = context(m, { conn })
    Promise.resolve().then(() => send('⏰ Sesi Audio Sticker berakhir setelah 60 detik. Kirim ulang foto/stiker untuk memulai lagi.')).catch(() => {})
  }, Math.max(0, session.expiresAt - Date.now()))
  session.timer.unref?.()
}

function audioTarget(m, own = detectMediaInfo(m), quoted = detectMediaInfo(m.quoted)) {
  if (['image', 'webp'].includes(own.kind)) return null
  if (['audio', 'video'].includes(own.kind)) return { node: m, info: own }
  if (['audio', 'video'].includes(quoted.kind)) return { node: m.quoted, info: quoted }
  return null
}

function audioExt(info) {
  return info.kind === 'video' ? 'mp4' : /ogg|opus/.test(info.mime) ? 'ogg'
    : /wav/.test(info.mime) ? 'wav' : /mp4|m4a|aac/.test(info.mime) ? 'm4a' : 'mp3'
}

async function consumeSession(m, extra, session, target, self) {
  const { conn, send, react } = context(m, extra, self)
  const signal = session.controller.signal
  session.processing = true
  clearTimeout(session.timer)
  await react('⏳')
  try {
    const buffer = await downloadBuffer(target.node, target.info, conn, signal)
    const audio = await buildAudioMessageFromBuffer(conn, buffer, audioExt(target.info), target.info.seconds, { signal })
    signal.throwIfAborted()
    await sendCombinedAudioSticker(conn, m.chat, session.stickerBuffer, session.isAnimated, audio, { signal })
    clearSession(conn, sessionKey(m), session)
    await react('✅')
  } catch (error) {
    if (signal.aborted) return
    session.processing = false
    if (Date.now() >= session.expiresAt) clearSession(conn, sessionKey(m), session)
    else armSession(conn, m, session)
    console.error('[AUDIOSTICKER SESSION]', error)
    await react('❌')
    await send(`❌ Gagal menggabungkan suara: ${error.message}${signal.aborted ? '\nSesi sudah berakhir. Kirim ulang foto.' : '\nSesi masih aktif; coba audio lain sebelum waktu habis.'}`)
  }
}

function helpText(prefix, command) {
  return `*AUDIO STICKER*\n\n` +
    `• Kirim/reply foto atau stiker dengan ${prefix}${command}, lalu kirim audio, voice note, atau video dalam 60 detik.\n` +
    `• Kirim/reply video maksimal 25 detik dengan ${prefix}${command} untuk stiker bergerak + suara video.\n` +
    `• Pack custom: ${prefix}${command} Pack|Author\n` +
    `• Batalkan: ${prefix}${command} batal\n\nAudio dipotong maksimal 25 detik.`
}

async function handler(m, extra = {}) {
  const { conn, send, react } = context(m, extra, this)
  const { usedPrefix = '.', command = 'audiosticker' } = extra
  const sessions = conn.audioStickerSessions ||= new Map()
  const key = sessionKey(m)
  let active = sessions.get(key)
  const text = String(extra.text || '').trim()
  if (/^(batal|cancel|stop)$/i.test(text)) {
    if (!active) return send('Tidak ada sesi Audio Sticker yang aktif.')
    clearSession(conn, key, active)
    await react('✅')
    return send('✅ Sesi Audio Sticker dibatalkan.')
  }
  if (active?.processing) return send('⏳ Audio Sticker sedang diproses. Tunggu hasilnya atau batalkan sesi.')
  if (active && Date.now() >= active.expiresAt) { clearSession(conn, key, active); active = null }
  const own = detectMediaInfo(m)
  const quoted = detectMediaInfo(m.quoted)
  const target = audioTarget(m, own, quoted)
  if (active && target) return consumeSession(m, extra, active, target, this)
  const visual = ['image', 'webp', 'video'].includes(own.kind) ? { node: m, info: own }
    : ['image', 'webp', 'video'].includes(quoted.kind) ? { node: m.quoted, info: quoted } : null
  if (!visual) return send(active ? `⏳ Sesi masih aktif. Kirim audio/voice note/video atau reply audio dengan ${usedPrefix}${command}.\nBatalkan: ${usedPrefix}${command} batal` : helpText(usedPrefix, command))
  if (visual.info.kind === 'video' && visual.info.seconds > MAX_DURATION) {
    await react('❌')
    return send('⚠️ Durasi video maksimal 25 detik untuk dijadikan Audio Sticker.')
  }
  clearSession(conn, key, active)
  const [pack, ...authors] = text.split('|')
  const session = { controller: new AbortController(), processing: true, timer: null,
    packname: pack.trim() || global.stickpack || global.packname || 'NAGATO MD',
    author: authors.join('|').trim() || global.stickauth || global.author || m.pushName || 'Sticker' }
  sessions.set(key, session)
  await react('⏳')
  try {
    const buffer = await downloadBuffer(visual.node, visual.info, conn, session.controller.signal)
    session.stickerBuffer = await buildStickerWithExif(buffer, visual.info.kind, session.packname, session.author, { signal: session.controller.signal })
    session.controller.signal.throwIfAborted()
    session.isAnimated = isWebpAnimated(session.stickerBuffer)
    const pairedAudio = visual.node === m && ['audio', 'video'].includes(quoted.kind) ? { node: m.quoted, info: quoted }
      : visual.node !== m && own.kind === 'audio' ? { node: m, info: own } : null
    if (pairedAudio) {
      const sound = await downloadBuffer(pairedAudio.node, pairedAudio.info, conn, session.controller.signal)
      const audio = await buildAudioMessageFromBuffer(conn, sound, audioExt(pairedAudio.info), pairedAudio.info.seconds, { signal: session.controller.signal })
      session.controller.signal.throwIfAborted()
      await sendCombinedAudioSticker(conn, m.chat, session.stickerBuffer, session.isAnimated, audio, { signal: session.controller.signal })
      clearSession(conn, key, session)
      await react('✅')
      return
    }
    if (visual.info.kind === 'video') {
      let audio
      try { audio = await buildAudioMessageFromBuffer(conn, buffer, 'mp4', visual.info.seconds, { signal: session.controller.signal }) }
      catch (error) { if (error.code !== 'NO_AUDIO_TRACK') throw error }
      if (audio) {
        session.controller.signal.throwIfAborted()
        await sendCombinedAudioSticker(conn, m.chat, session.stickerBuffer, session.isAnimated, audio, { signal: session.controller.signal })
        clearSession(conn, key, session)
        await react('✅')
        return
      }
    }
    session.processing = false
    session.expiresAt = Date.now() + SESSION_SECONDS * 1000
    armSession(conn, m, session)
    await send(`✦ *SESI AUDIO STICKER AKTIF* ✦\n\nPack: ${session.packname}\nAuthor: ${session.author}\nTipe: ${session.isAnimated ? 'Animasi' : 'Gambar'}\n\nKirim audio MP3/voice note/video dalam ${SESSION_SECONDS} detik. Audio dipotong maksimal ${MAX_DURATION} detik.\nAtau reply audio/video dengan ${usedPrefix}${command}.\nBatalkan: ${usedPrefix}${command} batal`)
    await react('✅')
  } catch (error) {
    if (session.controller.signal.aborted) return
    clearSession(conn, key, session)
    console.error('[AUDIOSTICKER]', error)
    await react('❌')
    await send(`❌ Gagal memproses media: ${error.message}`)
  }
}

// Called by the dispatcher only to allow pending media through its private-chat
// prefix gate. It must stay synchronous and must never accept ordinary chat text.
handler.acceptsSessionInput = function (m, extra = {}) {
  const conn = extra.conn || extra.sock || m?.conn || this
  if (!m || m.fromMe || m.key?.fromMe || m.isBaileys || /@(broadcast|newsletter)$/.test(m.chat || '')) return false
  const session = conn?.audioStickerSessions?.get(sessionKey(m))
  if (!session || session.processing || Date.now() >= session.expiresAt) return false
  if (extra.userData?.banned || extra.user?.banned || global.db?.data?.users?.[m.sender]?.banned || global.db?.data?.chats?.[m.chat]?.isBanned) return false
  if (m.isCommand || extra.match?.[0]?.[0]) return false
  const target = audioTarget(m)
  return Boolean(target && (target.node === m || !String(m.text || m.body || '').trim()))
}

handler.before = async function (m, extra = {}) {
  const conn = extra.conn || extra.sock || m?.conn || this
  const session = m && conn?.audioStickerSessions?.get(sessionKey(m))
  if (session && !session.processing && Date.now() >= session.expiresAt) {
    clearSession(conn, sessionKey(m), session)
    return false
  }
  if (!handler.acceptsSessionInput.call(this, m, extra)) return false
  await consumeSession(m, { ...extra, conn }, session, audioTarget(m), this)
  return true
}

handler.command = /^(audiosticker|stikeraudio|stickeraudio|figurinhasom|saudio)$/i
handler.tags = ['sticker']
handler.help = ['audiosticker [pack|author]']
handler.desc = 'Stiker gambar/GIF bersuara, maksimal 25 detik, dengan sesi audio 60 detik'
handler.limit = 1

export default handler
