import { transactUser } from '../lib/user-service.js'

let badwordRegex = /anj(k|g)|ajn?(g|k)|a?njin(g|k)|bajingan|b(a?n)?gsa?t|ko?nto?l|me?me?(k|q)|pe?pe?(k|q)|meki|titi(t|d)|pe?ler|tetek|toket|ngewe|go?blo?k|to?lo?l|idiot|(k|ng)e?nto?(t|d)|jembut|bego|dajj?al|janc(u|o)k|pantek|puki ?(mak)?|kimak|kampang|lonte|col(i|mek?)|pelacur|henceu?t|nigga|fuck|dick|bitch|tits|bastard|asshole|dontol|kontoi|ontol/i

export async function before(m, { isBotAdmin }) {
  if (m.isBaileys && m.fromMe) return true
  const chat = global.db.data.chats?.[m.chat]
  const isBadword = badwordRegex.exec(typeof m.text === 'string' ? m.text : '')

  if (chat?.antiBadword && isBadword && m.userJid) {
    let warningCount = 0
    const user = await transactUser(m.userJid, record => {
      const previous = Number.isSafeInteger(record.warning) && record.warning >= 0 ? record.warning : 0
      warningCount = previous + 1
      record.warning = warningCount
      if (warningCount >= 5) {
        record.banned = false
        record.warning = 0
      }
    }, { createIfMissing: false })

    if (user) {
      await m.reply('Jangan Toxic ya!!\n' + `kamu memiliki ${warningCount} warning` + '\nUntuk mematikan ketik *.disable antibadword*')
      if (warningCount >= 5 && m.isGroup && isBotAdmin && typeof this.groupParticipantsUpdate === 'function') {
        try {
          await this.groupParticipantsUpdate(m.chat, [m.sender], 'remove')
        } catch (error) {
          console.error(error)
        }
      }
    }
  }
  return true
}
