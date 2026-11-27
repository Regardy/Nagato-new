import PhoneNumber from 'awesome-phonenumber'
import { xpRange } from '../lib/levelling.js'
import { peekUser } from '../lib/user-service.js'

let handler = async (m, { conn }) => {
  let who = m.mentionedJid && m.mentionedJid[0]
    ? m.mentionedJid[0]
    : m.fromMe
    ? conn.user.jid
    : m.sender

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
  if (!snapshot) return m.reply('User tidak ada di database')
  const { user, entitlement } = snapshot

  let pp = './src/avatar_contact.png'
  try {
    pp = await conn.profilePictureUrl(who)
  } catch {}

  let level = user.level || 0
  let exp = user.exp || 0
  let limit = user.limit || 0
  let role = user.role || 'Beginner'

  // multiplier aman
  let { min, xp, max } = xpRange(level, global.multiplier || 1)

  let username = conn.getName(who)
  let premium = entitlement ? 'Yes' : 'No'
  const phoneNumber = userJid.endsWith('@s.whatsapp.net') ? userJid.split('@')[0] : null

  let str = `
*PROFILE*
• *Name:* ${username} ${user.registered ? '(' + user.name + ')' : ''} (@${who.split('@')[0]})
• *Number:* ${phoneNumber ? PhoneNumber('+' + phoneNumber).getNumber('international') : '-'}
• *Link:* ${phoneNumber ? `https://wa.me/${phoneNumber}` : '-'}
• *Age:* ${user.registered ? user.age : '-'}
• *Exp:* ${exp} (${exp - min} / ${xp})
• *Role:* ${role}
• *Limit:* ${limit}
• *Registered:* ${user.registered ? 'Yes' : 'No'}
• *Premium:* ${premium}
`.trim()

  conn.sendFile(m.chat, pp, 'pp.jpg', str, m, false, {
    contextInfo: { mentionedJid: [who] }
  })
}

handler.help = ['profile [@user]']
handler.tags = ['xp']
handler.command = /^profile$/i
handler.register = true

export default handler