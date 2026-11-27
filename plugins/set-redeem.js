import { flushDatabase } from '../lib/user-service.js'

let handler = async (m, { conn, text, usedPrefix, command }) => {
  try {
    if (!text) {
      return await m.reply(`*• Example:* ${usedPrefix + command} KODE|limit|exp|money|jam_expired\n\n*Contoh (Aktif 2 Jam):* ${usedPrefix + command} BONUS2026|100|5000|50000|2`)
    }

    const parts = text.split('|').map(value => value.trim())
    const [code, rawLimit, rawExp, rawMoney, rawHours] = parts
    if (parts.length !== 5 || !code || !rawLimit || !rawExp || !rawMoney || !rawHours) {
      return await m.reply(`*⚠️ Format salah atau kurang lengkap!* Gunakan tanda *|* sebagai pemisah.\n\n*Contoh:* .${command} BONUS2026|100|5000|50000|2`)
    }

    const parseNonnegativeSafeInteger = value => {
      if (!/^\d+$/.test(value)) return null
      const number = Number(value)
      return Number.isSafeInteger(number) ? number : null
    }
    const limit = parseNonnegativeSafeInteger(rawLimit)
    const exp = parseNonnegativeSafeInteger(rawExp)
    const money = parseNonnegativeSafeInteger(rawMoney)
    const hours = parseNonnegativeSafeInteger(rawHours)
    if (limit === null || exp === null || money === null) {
      throw new Error('Limit, EXP, dan money harus berupa bilangan bulat nonnegatif yang aman.')
    }
    if (hours === null || hours <= 0) throw new Error('Masa berlaku harus berupa jam bulat positif yang aman.')

    const expired = Date.now() + hours * 3600000
    if (!Number.isSafeInteger(expired) || !Number.isFinite(new Date(expired).getTime())) {
      throw new Error('Masa berlaku melewati batas waktu yang aman.')
    }

    const redeem = { code, limit, exp, money, expired }
    const hadPrevious = Object.prototype.hasOwnProperty.call(db.data, 'redeem')
    const previous = db.data.redeem
    db.data.redeem = redeem
    try {
      await flushDatabase()
    } catch (error) {
      if (hadPrevious) db.data.redeem = previous
      else delete db.data.redeem
      throw error
    }

    await m.reply('✅ Successfully created the redeem code with expiration time!')
    const channelId = '120363258256492594@newsletter'
    const announcement = `🎁 *NEW REDEEM CODE* 🎁\n\n` +
      `• Code: *${redeem.code}*\n` +
      `• Durasi: *${rawHours} Jam* ⏳\n\n` +
      `*Rewards:* \n` +
      `- 🎫 Limit: ${redeem.limit}\n` +
      `- ⚡ Exp: ${redeem.exp}\n` +
      `- 💵 Money: ${redeem.money}\n\n` +
      `Type *.claimredeem ${redeem.code}* to claim your rewards before it expires!`
    const res = await conn.sendMessage(channelId, { text: announcement })
    console.log('set-redeem send result:', res?.key || res)
  } catch (error) {
    console.error('set-redeem error:', error)
    await m.reply('❌ Error: ' + (error.message || error))
  }
}

handler.help = ['set-redeem *[code|limit|exp|money|hours]*']
handler.tags = ['owner']
handler.command = ['set-redeem']
handler.owner = true

export default handler
