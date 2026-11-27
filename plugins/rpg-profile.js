import PhoneNumber from 'awesome-phonenumber'
import moment from 'moment-timezone'
import { xpRange } from '../lib/levelling.js'
import { peekUser } from '../lib/user-service.js'

let handler = async (m, { conn }) => {

  let who = m.isGroup
    ? (m.mentionedJid?.[0] || m.quoted?.sender || m.sender)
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
  if (!snapshot) return m.reply('User tidak ada di database.')
  const { user, entitlement } = snapshot

  let pp = './src/avatar_contact.png'
  try {
    pp = await conn.profilePictureUrl(who, 'image')
  } catch {}

  const isOwner = entitlement === 'owner'
  const isPrems = Boolean(entitlement)
  // =====================================

  let {
    role = 'Newbie',
    level = 0,
    exp = 0,
    limit = 0,
    money = 0,
    registered = false,
    name = '',
    age = '-'
  } = user

  let { min, xp } = xpRange(level, global.multiplier || 1)

  let username = registered ? name : await conn.getName(who)
  let number = userJid.endsWith('@s.whatsapp.net')
    ? PhoneNumber('+' + userJid.split('@')[0]).getNumber('international')
    : '-'

  let bio = 'Tidak ada bio'
  try {
    bio = (await conn.fetchStatus(who))?.status || 'Tidak ada bio'
  } catch {}

  let timeNow = moment().tz('Asia/Jakarta')
  let date = timeNow.format('DD MMMM YYYY')
  let time = timeNow.format('HH:mm:ss')

  let limitText = isPrems ? 'Unlimited' : limit

  let text = `
🕒 ${time}

🎸 *RPG PROFILE*
──────────────
👤 Nama   : ${username}
🎂 Umur   : ${registered ? age : '-'}
💬 Bio    : ${bio}

🏷️ Tag    : @${who.split('@')[0]}
📱 Nomor  : ${number}

⭐ Level  : ${level}
✨ Exp    : ${exp - min} / ${xp}
🎴 Role   : ${role}
🍡 Limit  : ${limitText}
💰 Money  : ${money}
💗 Status : ${
  isOwner ? 'Owner' :
  isPrems ? 'Premium' :
  'Free User'
}

📅 ${date}
`.trim()

  await conn.sendFile(
    m.chat,
    pp,
    'merpg.jpg',
    text,
    m,
    false,
    { contextInfo: { mentionedJid: [who] } }
  )
}

handler.help = ['merpg']
handler.tags = ['rpg','info']
handler.command = /^(merpg)$/i
handler.group = true
handler.rpg = true

export default handler