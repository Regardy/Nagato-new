import fs from "fs"
import { peekUser } from '../lib/user-service.js'

const handler = async (m, { conn }) => {
  const mention = m.mentionedJid?.[0]
  const who = mention || (m.fromMe ? conn.user.jid : m.sender)
  // Resolve only the database key; leave the mention and quoted message untouched.
  const targetJid = mention && conn.decodeJid(mention)
  const isSelf = !mention || targetJid === m.sender
  let userJid = isSelf ? m.userJid : targetJid
  if (!isSelf && /^\d+@lid$/.test(userJid || '')) {
    const resolved = await conn.findUserId(userJid).catch(() => null)
    const phoneNumber = conn.decodeJid(resolved?.phoneNumber)
    if (/^\d+@s\.whatsapp\.net$/.test(phoneNumber || '')) userJid = phoneNumber
  }
  const snapshot = /^\d+@(s\.whatsapp\.net|lid)$/.test(userJid || '')
    ? await peekUser(userJid, { withEntitlement: true })
    : null
  if (!snapshot) return m.reply(`User ${who} not in database`)
  const { user, entitlement } = snapshot

  const devs = global.owner.filter(([_, __, isDev]) => isDev).map(([num]) => num.replace(/\D/g, '') + '@s.whatsapp.net')
  const isMods = devs.includes(userJid)
  const isOwner = entitlement === 'owner'
  const isPrems = Boolean(entitlement)

  const caption = `
▧「 *BANK INFO* 」
│ Name: ${user.registered ? user.name : conn.getName(m.sender)}
│ Status: ${isMods ? 'Developer' : isOwner ? 'Owner' : isPrems ? 'Premium User' : user.level > 999 ? 'Elite User' : 'Free User'}
│ Registered: ${user.registered ? 'Yes' : 'No'}
│ 
│ Atm: ${user.atm > 0 ? 'Level ' + toRupiah(user.atm) : '✖️'}
│ Bank: ${toRupiah(user.bank)} / ${toRupiah(user.fullatm)}
│ Money: ${toRupiah(user.money)}
│ Chip: ${toRupiah(user.chip)}
│ Robo: ${user.robo > 0 ? 'Level ' + user.robo : '✖️'}
└────···
`.trim()

  await conn.sendMessage(m.chat, {
    text: caption
  }, { quoted: m })
}

handler.help = ['bankcek']
handler.tags = ['rpg']
handler.command = /^(bankcek)$/i
handler.register = true
handler.group = true
handler.rpg = true
export default handler

const flaImg = [
  'https://flamingtext.com/net-fu/proxy_form.cgi?&imageoutput=true&script=water-logo&fontsize=90&doScale=true&scaleWidth=800&scaleHeight=500&fontsize=100&fillTextColor=%23000&shadowGlowColor=%23000&backgroundColor=%23000&text=',
  'https://flamingtext.com/net-fu/proxy_form.cgi?&imageoutput=true&script=crafts-logo&fontsize=90&doScale=true&scaleWidth=800&scaleHeight=500&text=',
  'https://flamingtext.com/net-fu/proxy_form.cgi?&imageoutput=true&script=amped-logo&doScale=true&scaleWidth=800&scaleHeight=500&text=',
  'https://www6.flamingtext.com/net-fu/proxy_form.cgi?&imageoutput=true&script=sketch-name&doScale=true&scaleWidth=800&scaleHeight=500&fontsize=100&fillTextType=1&fillTextPattern=Warning!&text=',
  'https://www6.flamingtext.com/net-fu/proxy_form.cgi?&imageoutput=true&script=sketch-name&doScale=true&scaleWidth=800&scaleHeight=500&fontsize=100&fillTextType=1&fillTextPattern=Warning!&fillColor1Color=%23f2aa4c&fillColor2Color=%23f2aa4c&backgroundColor=%23101820&text='
]

const toRupiah = number => parseInt(number).toLocaleString().replace(/,/g, ".")