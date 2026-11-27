import { transactUser } from '../lib/user-service.js'

let handler = m => m

handler.before = async function (m) {
  if (!m.userJid) return
  await transactUser(m.userJid, user => {
    const expired = user.premiumTime !== Infinity && user.premiumTime <= Date.now()
    const permanent = user.premiumTime === Infinity || (user.premium === true && user.premiumTime === null)
    if (user.role === 'Premium user' && expired && !permanent) {
      user.role = 'Free user'
      user.premiumTime = 0
      user.premium = false
    }
  }, { createIfMissing: false })
}

export default handler
