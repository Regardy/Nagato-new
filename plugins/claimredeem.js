import { transactUser } from '../lib/user-service.js';

let handler = async (m, { conn, text, usedPrefix, command }) => {
  let activeRedeem, remainingTimeString;
  const user = await transactUser(m.userJid, (user) => {
    activeRedeem = { ...(db.data.redeem || { code: '', limit: 0, exp: 0, money: 0, expired: 0 }) };
    const currentTime = Date.now();
    if (activeRedeem.expired && currentTime > activeRedeem.expired) return { cancelled: true, reason: 'EXPIRED' };
    const lastDeliveryTime = user.lastredeem || 0;
    const timeDiff = currentTime - lastDeliveryTime;
    if (timeDiff < 300000) {
      remainingTimeString = clockString(300000 - timeDiff);
      return { cancelled: true, reason: 'COOLDOWN' };
    }
    if (!text) return { cancelled: true, reason: 'EMPTY_CODE' };
    if (text.trim() !== activeRedeem.code) return { cancelled: true, reason: 'INVALID_CODE' };
    user.limit = (user.limit || 0) + activeRedeem.limit;
    user.exp = (user.exp || 0) + activeRedeem.exp;
    user.money = (user.money || 0) + activeRedeem.money;
    user.lastredeem = currentTime;
  });

  if (user.cancelled && user.reason === 'EXPIRED') {
    m.reply('❌ *[ REDEEM CODE EXPIRED ]*\nMaaf, kode redeem ini sudah hangus/melewati batas waktu.');
    return;
  }
  
  if (user.cancelled && user.reason === 'COOLDOWN') {
    conn.reply(m.chat, `‼️ You have claimed a redeem code recently. Wait for: ${remainingTimeString}`, m);
    return;
  }
  
  if (user.cancelled && user.reason === 'EMPTY_CODE') throw `*• Example:* .claimredeem ${activeRedeem.code || 'KODE'}`;
  
  if (!user.cancelled) {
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