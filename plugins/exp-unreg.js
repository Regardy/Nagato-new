import { createHash } from 'crypto'
import { transactUser } from '../lib/user-service.js'

let handler = async function (m, { args, usedPrefix, command }) {
  if (!args[0]) throw `Serial Number kosong! Ketik *${usedPrefix}sn* terlebih dahulu untuk melihat SN kamu.`

  const sn = createHash('md5').update(m.userJid).digest('hex')
  if (args[0].trim() !== sn) throw 'Serial Number yang kamu masukkan salah! Periksa kembali SN kamu.'

  const user = await transactUser(m.userJid, (user) => {
    user.registered = false
  }, { createIfMissing: false })
  if (!user) return
  m.reply('```Success Unregister! Akun kamu berhasil dihapus dari database.```')
}

handler.help = ['', 'ister'].map(v => 'unreg' + v + ' <SN|SERIAL NUMBER>')
handler.tags = ['main']
handler.command = /^unreg(ister)?$/i
handler.register = true

export default handler