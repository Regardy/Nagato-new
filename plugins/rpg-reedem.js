/*
*Plugins : Rpg-Reedem*
*atur sesuai sc mu ya adick adick*
   *Credits :*
https://whatsapp.com/channel/0029VavBc6uHAdNdbgCgOK0k

*/


import { transactUser } from '../lib/user-service.js';

let handler = async (m, { conn, args }) => {
  try {
    if (args.length === 0) return conn.reply(m.chat, '[❗] Silakan masukkan kode redeemnya', m)
    
    let kodeValid = ['zenzxcukiganteng']; // ganti aja
    const user = await transactUser(m.userJid, (user) => {
      if (!kodeValid.includes(args[0])) return { cancelled: true, reason: 'INVALID_CODE' };
      const waktuSekarang = new Date();
      const waktuTerakhir = new Date(user.lastcode || 0);
      const selisihWaktu = waktuSekarang - waktuTerakhir;
      if (!(selisihWaktu > 86400000)) return { cancelled: true, reason: 'COOLDOWN' };
      user.lastcode = waktuSekarang.getTime();
      user.exp += 250000;
      user.limit += 25;
      user.bank += 25000;
      user.money += 250000;
    });

    if (user.reason !== 'INVALID_CODE' || !user.cancelled) {
      if (!user.cancelled) { // 1 hari
        conn.reply(m.chat, '*🎉🙀Congratulations!*\n\nKamu telah mendapatkan:\n+25000 XP\n+25000 Money\n+25000 Nabung Money\n+25 Limit', m)
      } else {
        conn.reply(m.chat, '[🐣]Kode sudah digunakan, harap tunggu sampai besok!', m)
      }
    } else {
      conn.reply(m.chat, '[❌] Kode redeem tidak valid!', m)
    }
  } catch (e) {
    console.error(e);
    conn.reply(m.chat, '[🐧]Terjadi kesalahan.', m)
  }
}

handler.help = ['reedem <kode>']
handler.tags = ['rpg']
handler.command = /^reedem$/i
export default handler;























/*
https://whatsapp.com/channel/0029VavBc6uHAdNdbgCgOK0k   

Sesuaikan sama sc mu
*/