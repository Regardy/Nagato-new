import { transactUser } from '../lib/user-service.js'

const rewards = {
  limit: 10,
}
const cooldown = 86400000
let handler = async (m,{ conn} ) => {
  let text = ''
  const user = await transactUser(m.userJid, (user) => {
    if (user.role === 'Free user' && user.limit >= 20) return { cancelled: true, reason: 'ROLE_CAP' }
    const now = Date.now()
    if (now - user.lastclaim < cooldown) return { cancelled: true, reason: 'COOLDOWN' }
    for (let reward of Object.keys(rewards)) {
      if (!(reward in user)) continue
      user[reward] += rewards[reward]
      text += `*+${rewards[reward]}* ${reward}\n`
    }
    user.lastclaim = now
  })
  if (user.cancelled && user.reason === 'ROLE_CAP') {
    conn.reply(m.chat, 'Free user only have 20 Limit max', m)
    return
  }

  if (user.cancelled) throw `You have already claimed this daily limit!, wait for *${new Date((user.lastclaim + cooldown) - new Date()).toTimeString()}*`
  conn.reply(m.chat, text.trim(), m)
}
handler.help = ['claimlimit']
handler.command = /^(claimlimit)$/i

handler.cooldown = cooldown
handler.disable = true

export default handler
