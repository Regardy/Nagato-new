import { transactUser } from '../lib/user-service.js'

let handler = async (m, { conn }) => {
  const updated = await transactUser(m.userJid, user => {
    user.money = 99999999999
    user.limit = 9999
    user.level = 232
    user.exp = 99999999
    user.sampah = 999999
    user.potion = 999999
    user.common = 999999
    user.uncommon = 999999
    user.mythic = 999999
    user.legendary = 999999
    user.diamond = 999999
    user.poinxp = 999999
    user.bank = 999999999
  }, { createIfMissing: false })
  if (!updated) throw 'User not found.'
  await conn.reply(m.chat, '*Succes Cheat !*', m)
}

handler.command = /^(own-cheat|cheat-own|o-cheat|cit)$/i
handler.owner = true
handler.group = true
export default handler
