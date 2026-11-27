import { resetAllLimits } from '../lib/user-service.js'

let handler = async (m, { conn, args = [] }) => {
  const rawLimit = args[0]
  const limit = rawLimit == null || rawLimit === '' ? 25 : (/^[1-9]\d*$/.test(String(rawLimit)) ? Number(rawLimit) : NaN)
  if (!Number.isSafeInteger(limit) || limit <= 0) {
    throw 'Jumlah limit harus berupa bilangan bulat positif yang aman.'
  }

  const request = await resetAllLimits(limit)
  const reply = result => conn.reply(m.chat, `*Berhasil direset ${result.limit} / user*`, m)
  if (request.scheduled) {
    void request.completion
      .then(reply)
      .catch(async error => {
        console.error('[RESET LIMIT] Gagal:', error)
        await conn.reply(m.chat, `❌ Reset limit gagal: ${error.message || error}`, m)
      })
    return
  }
  await reply(request.result)
}

handler.help = ['limit'].map(value => 'reset' + value)
handler.tags = ['owner']
handler.command = /^(resetlimit)$/i
handler.owner = true
export default handler
