import { transactUser } from '../lib/user-service.js'

let handler = async(m, { conn }) => {
    let timers
    const user = await transactUser(m.userJid, (user) => {
        const now = Date.now()
        let __timers = (now - user.freelimit)
        let _timers = (79200000 - __timers)
        timers = clockString(_timers)
        if (!(now - user.freelimit > 79200000)) return { cancelled: true }
        if (user.limit >= 1) return { cancelled: true, reason: 'LIMIT_NOT_EMPTY' }
        user.limit += 5
        user.freelimit = now
    })
    if (user.cancelled) {
        if (user.reason === 'LIMIT_NOT_EMPTY') throw '_Limit Kamu Harus 0 Untuk Mengambil Free Limit_'
        return m.reply(`_Silahkan Tunggu Selama_ _*${timers}*_ _Untuk Mengambil Limit Kembali..._`)
    }
    m.reply(`_Sukses Mendapatkan_\n_+${rpg.emoticon('limit')}5 Limit_`)
}
handler.help = ['freelimit']
handler.tags = ['rpg']
handler.command = /^(freelimit)$/i
handler.register = true
handler.group = true
export default handler

function clockString(ms) {
  let h = Math.floor(ms / 3600000)
  let m = Math.floor(ms / 60000) % 60
  let s = Math.floor(ms / 1000) % 60
  console.log({ms,h,m,s})
  return [h, m, s].map(v => v.toString().padStart(2, 0) ).join(':')
}