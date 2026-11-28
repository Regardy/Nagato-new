import { transactUser } from '../lib/user-service.js'

let handler = m => m

handler.all = async function (m) {
  if (!m.userJid) return
  await transactUser(m.userJid, user => {
    // Repair legacy EXP before strict transaction validation. Preserve the
    // integer portion, clamp out-of-range values, and give no XP for corrupt
    // nonnumeric/non-finite data (including null from JSON NaN/Infinity).
    const exp = typeof user.exp === 'string' && user.exp.trim() !== ''
      ? Number(user.exp) : user.exp
    user.exp = typeof exp === 'number' && Number.isFinite(exp)
      ? Math.trunc(Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, exp))) : 0
    for (const [field, maximum] of [
      ['money', Number.MAX_SAFE_INTEGER],
      ['health', 100000],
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
