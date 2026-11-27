const USER_JID_PATTERN = /^\d+@(s\.whatsapp\.net|lid)$/
const PHONE_JID_PATTERN = /^\d+@s\.whatsapp\.net$/

function cleanJid(value, conn) {
  if (typeof value !== 'string') return ''
  let jid = value
  try {
    if (typeof conn?.decodeJid === 'function') jid = conn.decodeJid(jid) || jid
  } catch {
    // Local device-suffix normalization below is still safe.
  }
  return String(jid).replace(/:\d+@/g, '@')
}

/**
 * Normalize a caller-supplied PN/LID without merging namespaces. LIDs map to a
 * PN only when the connection supplies a canonical phoneNumber for that LID.
 * Bare phone numbers are accepted as explicit PN input; malformed values return
 * null. An unresolved LID remains an LID and is never converted from its digits.
 */
export async function resolveUserJid(candidate, conn) {
  if (typeof candidate !== 'string') return null
  let input = candidate.trim()
  if (!input) return null

  if (/^\+?[\d\s().-]+$/.test(input)) {
    const digits = input.replace(/\D/g, '')
    if (digits.length < 5 || digits.length > 15) return null
    input = `${digits}@s.whatsapp.net`
  } else {
    input = cleanJid(input, conn)
    if (!USER_JID_PATTERN.test(input)) return null
  }

  if (PHONE_JID_PATTERN.test(input)) return input
  if (typeof conn?.findUserId !== 'function') return input

  const resolved = await Promise.resolve().then(() => conn.findUserId(input)).catch(() => null)
  const phoneNumber = cleanJid(resolved?.phoneNumber, conn)
  return PHONE_JID_PATTERN.test(phoneNumber) ? phoneNumber : input
}
