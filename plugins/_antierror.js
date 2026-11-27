import { transactUser } from '../lib/user-service.js'

let handler = m => m

handler.all = async function (m) {
  if (!m.userJid) return
  await transactUser(m.userJid, user => {
    for (const [field, maximum] of [
      ['money', Number.MAX_SAFE_INTEGER],
      ['health', 100000],
      ['exp', Number.MAX_SAFE_INTEGER],
      ['limit', Number.MAX_SAFE_INTEGER],
      ['bank', Number.MAX_SAFE_INTEGER],
    ]) {
      const value = typeof user[field] === 'string' && user[field].trim() !== ''
        ? Number(user[field]) : user[field]
      if (typeof value === 'number' && Number.isFinite(value)) {
        user[field] = Math.min(maximum, Math.max(0, value))
      }
    }
  }, { createIfMissing: false })
}

export default handler
