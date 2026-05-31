let handler = async (m, { conn, text, usedPrefix, command }) => {
  const user = global.db.data.users[m.sender];
  
  db.data.redeem = db.data.redeem || { code: '', limit: 0, exp: 0, money: 0, expired: 0 };
  
  // 1. CEK APAKAH KODE REDEEM SUDAH EXPIRED
  if (db.data.redeem.expired && Date.now() > db.data.redeem.expired) {
    m.reply('❌ *[ REDEEM CODE EXPIRED ]*\nMaaf, kode redeem ini sudah hangus/melewati batas waktu.');
    return;
  }
  
  const lastDeliveryTime = user.lastredeem || 0;
  const currentTime = new Date().getTime();
  const timeDiff = currentTime - lastDeliveryTime;
  
  if (timeDiff < 300000) { 
    const remainingTime = 300000 - timeDiff;
    const remainingTimeString = clockString(remainingTime);
    conn.reply(m.chat, `‼️ You have claimed a redeem code recently. Wait for: ${remainingTimeString}`, m);
    return;
  }
  
  if (!text) throw `*• Example:* .claimredeem ${db.data.redeem.code || 'KODE'}`;
  
  let activeRedeem = db.data.redeem;
  
  if (text.trim() === activeRedeem.code) {
    user.limit = (user.limit || 0) + activeRedeem.limit;
    user.exp = (user.exp || 0) + activeRedeem.exp;
    user.money = (user.money || 0) + activeRedeem.money;
    
    user.lastredeem = Date.now(); 
    
    m.reply(`🎉 *Congratulations!* You successfully claimed the redeem code.\n\n` +
            `*You Got:* \n` +
            `- 🎫 Limit: +${activeRedeem.limit}\n` +
            `- ⚡ Exp: +${activeRedeem.exp}\n` +
            `- 💵 Money: +${activeRedeem.money}\n\n` +
            `*Thank you for using Furina, hopefully the future will be better than before*`);
            
  } else {
    m.reply('*[ INVALID REDEEM CODE ]*');
  }
};

handler.help = ["claimredeem"].map(a => a + ' *[code redeem]*');
handler.tags = ["main"];
handler.command = ["claimredeem"];

export default handler;

function clockString(ms) {
  let h = isNaN(ms) ? '--' : Math.floor(ms / 3600000) % 24;
  let m = isNaN(ms) ? '--' : Math.floor(ms / 60000) % 60;
  let s = isNaN(ms) ? '--' : Math.floor(ms / 1000) % 60;
  return `[ ${h} Hours ${m} Minute ${s} Second ]`;
}