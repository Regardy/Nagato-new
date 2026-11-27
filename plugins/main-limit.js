import { peekUser } from '../lib/user-service.js'

let handler = async (m, { conn }) => {
  let who

  if (m.isGroup) {
    who = m.mentionedJid?.[0] || m.sender
  } else {
    who = m.sender
  }

  // Resolve only the database key; keep who/m.sender for transport and display.
  let userJid = who === m.sender ? m.userJid : conn.decodeJid(who)
  if (who !== m.sender && userJid?.endsWith('@lid')) {
    const resolved = await conn.findUserId(userJid).catch(() => null)
    const phoneNumber = conn.decodeJid(resolved?.phoneNumber)
    if (/^\d+@s\.whatsapp\.net$/.test(phoneNumber || '')) userJid = phoneNumber
  }
  const snapshot = /^\d+@(s\.whatsapp\.net|lid)$/.test(userJid || '')
    ? await peekUser(userJid, { withEntitlement: true })
    : null
  if (!snapshot) return m.reply('Pengguna tidak ditemukan di database.')
  const { user, entitlement } = snapshot

  const isOwner = entitlement === 'owner'
  const isPrems = Boolean(entitlement)

  const name = user.registered ? user.name : await conn.getName(who)

  const limitNow = user.limit || 0
  const limitMax = 1000

  m.reply(`
✦ ──『 🍓 𝑳𝑰𝑴𝑰𝑻 𝑼𝑺𝑬𝑹 🍓 』── ✦

👤 Nama      : ${name}
💢 Status    : ${
  isOwner ? 'Owner' :
  isPrems ? 'Premium User' :
  user.level > 999 ? 'Elite User' :
  'Free User'
}
✨ Limit     : ${isPrems ? 'Unlimited' : `${limitNow} / ${limitMax}`}

`.trim())
}

handler.help = ['limit']
handler.tags = ['xp']
handler.command = /^(limit)$/i
handler.register = false

export default handler