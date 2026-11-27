import { transactUser } from '../lib/user-service.js'
import { resolveUserJid } from '../lib/user-jid.js'

let handler = async (m, { conn, args = [], usedPrefix = '.', command = 'addprem' }) => {
  const isAdd = /add|tambah|\+/.test(command)
  const isDelete = /del|hapus|-/.test(command)
  if (!isAdd && !isDelete) throw 'Perintah premium tidak dikenal.'

  const explicitTarget = m.quoted?.sender || m.mentionedJid?.[0]
  const duration = isAdd ? args[0] : null
  const targetInput = explicitTarget || (isAdd ? args[1] : args[0])
  if (!targetInput || (isAdd && !duration)) {
    throw `Contoh:\n${usedPrefix + command} ${isAdd ? '30 ' : ''}628xxxx`
  }
  const who = await resolveUserJid(targetInput, conn)
  if (!who) throw 'Nomor atau JID user tidak valid.'

  let premiumUntil
  let permanent = false
  if (isAdd) {
    if (String(duration).toLowerCase() === 'permanen') {
      permanent = true
      premiumUntil = Infinity
    } else {
      if (!/^[1-9]\d*$/.test(String(duration))) throw 'Durasi hanya menerima angka hari positif atau permanen.'
      const days = Number(duration)
      const durationMs = days * 86400000
      if (!Number.isSafeInteger(days) || !Number.isSafeInteger(durationMs)) throw 'Durasi melewati batas bilangan aman.'
      await transactUser(who, user => {
        const now = Date.now()
        const stored = user.premiumTime
        const wasPermanent = stored === Infinity || (user.premium === true && stored === null)
        const base = wasPermanent ? Infinity : Number.isSafeInteger(stored) && stored > now ? stored : now
        const next = base + durationMs
        if (next !== Infinity && (!Number.isSafeInteger(next) || !Number.isFinite(new Date(next).getTime()))) {
          throw new Error('Waktu premium melewati batas aman.')
        }
        user.premium = true
        user.premiumTime = next
        premiumUntil = next
      })
    }
    if (permanent) {
      await transactUser(who, user => {
        user.premium = true
        user.premiumTime = Infinity
      })
    }
  } else {
    await transactUser(who, user => {
      user.premium = false
      user.premiumTime = 0
    }, { createIfMissing: false }).then(user => {
      if (!user) throw new Error('User not found.')
    })
    premiumUntil = 0
  }

  const date = new Date().toLocaleDateString()
  const text = isAdd
    ? permanent
      ? `✅ *Success*\n\n👤 User : ${who.split('@')[0]}\n⭐ Status : Premium Permanen\n📅 Tanggal : ${date}`
      : `✅ *Success*\n\n👤 User : ${who.split('@')[0]}\n🕒 Durasi : ${duration} Hari\n📅 Berakhir : ${new Date(premiumUntil).toLocaleDateString()}`
    : `⚠️ *Success*\n\n👤 User : ${who.split('@')[0]}\nStatus premium dihapus pada ${date}.`

  await conn.sendMessage(m.chat, { text, contextInfo: {} })
  await conn.sendMessage(who, { text, contextInfo: {} })
}

handler.help = ['addprem <hari> <nomor>', 'delprem <nomor>']
handler.tags = ['owner']
handler.command = /^(add|tambah|\+|del|hapus|-)p(rem)?$/i
handler.owner = true

export default handler
