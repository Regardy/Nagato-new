let handler = async (m, { conn, text, usedPrefix, command }) => {
  try {
    db.data.redeem = db.data.redeem || {};
    
    if (!text) {
      return await m.reply(`*• Example:* ${usedPrefix + command} KODE|limit|exp|money|jam_expired\n\n*Contoh (Aktif 2 Jam):* ${usedPrefix + command} BONUS2026|100|5000|50000|2`);
    }
    
    let parts = text.split('|').map(v => v.trim());
    let [code, limit, exp, money, hours] = parts;
    
    if (!code || !limit || !exp || !money || !hours || parts.length < 5) {
      return await m.reply(`*⚠️ Format salah atau kurang lengkap!* Gunakan tanda *|* sebagai pemisah.\n\n*Contoh:* .${command} BONUS2026|100|5000|50000|2`);
    }
    
    let expiredTime = Date.now() + (parseInt(hours) * 3600000);
    
    db.data.redeem = {
      code: code,
      limit: parseInt(limit) || 0,
      exp: parseInt(exp) || 0,
      money: parseInt(money) || 0,
      expired: expiredTime
    };
    
    await m.reply('✅ Successfully created the redeem code with expiration time!');
    
    let channelId = '120363258256492594@newsletter'; 
    
    let hasil = `🎁 *NEW REDEEM CODE* 🎁\n\n` +
                `• Code: *${db.data.redeem.code}*\n` +
                `• Durasi: *${hours} Jam* ⏳\n\n` +
                `*Rewards:* \n` +
                `- 🎫 Limit: ${db.data.redeem.limit}\n` +
                `- ⚡ Exp: ${db.data.redeem.exp}\n` +
                `- 💵 Money: ${db.data.redeem.money}\n\n` +
                `Type *.claimredeem ${db.data.redeem.code}* to claim your rewards before it expires!`;
    
    const res = await conn.sendMessage(channelId, { text: hasil });
    console.log('set-redeem send result:', res?.key || res);
  } catch (e) {
    console.error('set-redeem error:', e);
    await m.reply('❌ Error: ' + (e.message || e));
  }
};

handler.help = ["set-redeem"].map(a => a + ' *[code|limit|exp|money|hours]*');
handler.tags = ["owner"];
handler.command = ["set-redeem"];
handler.owner = true;

export default handler;