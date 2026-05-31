let handler = async (m, { conn, text, usedPrefix, command }) => {
  db.data.redeem = db.data.redeem || {};
  
  // 1. VALIDASI AWAL
  if (!text) {
    return m.reply(`*• Example:* ${usedPrefix + command} KODE|limit|exp|money|jam_expired\n\n*Contoh (Aktif 2 Jam):* ${usedPrefix + command} BONUS2026|100|5000|50000|2`);
  }
  
  // Memotong teks dan langsung menghapus spasi liar (trim) di tiap bagian
  let parts = text.split('|').map(v => v.trim());
  let [code, limit, exp, money, hours] = parts;
  
  // 2. VALIDASI KEDUA (Dipastikan harus ada 5 data lengkap)
  if (!code || !limit || !exp || !money || !hours || parts.length < 5) {
    return m.reply(`*⚠️ Format salah atau kurang lengkap!* Gunakan tanda *|* sebagai pemisah.\n\n*Contoh:* .${command} BONUS2026|100|5000|50000|2`);
  }
  
  // 3. PROSES SIMPAN
  let expiredTime = Date.now() + (parseInt(hours) * 3600000);
  
  db.data.redeem = {
    code: code,
    limit: parseInt(limit) || 0,
    exp: parseInt(exp) || 0,
    money: parseInt(money) || 0,
    expired: expiredTime
  };
  
  // Beri tahu Owner kalau proses sukses
  m.reply('✅ Successfully created the redeem code with expiration time!');
  
  // 4. KIRIM KE SALURAN WHATSAPP
  let channelId = '120363xxxxxxxxxxxx@newsletter'; // <--- PASTIKAN ID INI SUDAH BENAR
  
  let hasil = `🎁 *NEW REDEEM CODE* 🎁\n\n` +
              `• Code: *${db.data.redeem.code}*\n` +
              `• Durasi: *${hours} Jam* ⏳\n\n` +
              `*Rewards:* \n` +
              `- 🎫 Limit: ${db.data.redeem.limit}\n` +
              `- ⚡ Exp: ${db.data.redeem.exp}\n` +
              `- 💵 Money: ${db.data.redeem.money}\n\n` +
              `Type *.claimredeem ${db.data.redeem.code}* to claim your rewards before it expires!`;
  
  await conn.reply(channelId, hasil, null);
};

handler.help = ["set-redeem"].map(a => a + ' *[code|limit|exp|money|hours]*');
handler.tags = ["owner"];
handler.command = ["set-redeem"];
handler.owner = true;

export default handler;