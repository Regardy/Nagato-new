import { createHash } from 'crypto'

let handler = async function (m, { args, usedPrefix, command }) {
  if (!args[0]) throw `Serial Number kosong! Ketik *${usedPrefix}sn* terlebih dahulu untuk melihat SN kamu.`
  
  // 1. SINKRONISASI JID: Amankan mapping nomor (Antidote LID/NaN) agar sama dengan database
  let JID_USER = m.sender
  if (m.sender && (m.sender.endsWith('@lid') || m.sender.startsWith('1735'))) {
    const resolved = await this.findUserId(m.sender).catch(() => null)
    if (resolved && resolved.phoneNumber) {
      JID_USER = resolved.phoneNumber.split('@')[0] + '@s.whatsapp.net'
    }
  }

  let user = global.db.data.users[JID_USER]
  
  // 2. GENERATE ULANG SN BERDASARKAN JID YANG SUDAH BERSIH
  let sn = createHash('md5').update(JID_USER).digest('hex')
  
  // Pengecekan Serial Number
  if (args[0].trim() !== sn) throw 'Serial Number yang kamu masukkan salah! Periksa kembali SN kamu.'
  
  // 3. EKSEKUSI UNREGISTER
  user.registered = false
  m.reply('```Success Unregister! Akun kamu berhasil dihapus dari database.```')
}

handler.help = ['', 'ister'].map(v => 'unreg' + v + ' <SN|SERIAL NUMBER>')
handler.tags = ['main']
handler.command = /^unreg(ister)?$/i
handler.register = true

export default handler