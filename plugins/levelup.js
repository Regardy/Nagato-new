import fetch from 'node-fetch';
import { canLevelUp, xpRange, getRoleByLevel } from '../lib/levelling.js';

let handler = async (m, { conn, usedPrefix }) => {
  let who = m.sender;
  let name = conn.getName(m.sender);
  let discriminator = who.substring(9, 13);
  let pp = 'https://i.pinimg.com/564x/d4/17/75/d41775c2a051fe94269e71bdcbd240a5.jpg';
  
  try {
    pp = await conn.profilePictureUrl(m.sender, 'image');
  } catch (e) {
  } finally {
    let user = global.db.data.users[m.sender];
    let { min, xp, max } = xpRange(user.level, global.multiplier);

    if (!canLevelUp(user.level, user.exp, global.multiplier)) {
      await conn.reply(m.chat, `Level ${name} ${user.level} (${user.exp - min}/${xp})\nKurang ${max - user.exp} EXP lagi!`.trim(), m);
    }

    let before = user.level * 1;

    while (canLevelUp(user.level, user.exp, global.multiplier)) {
      user.level++;
    }

    user.role = getRoleByLevel(user.level)

    let rewards = []
    const levelRewards = [
      { level: 10, limit: 15, money: 5000, text: 'Limit +15, Uang +5000' },
      { level: 20, limit: 25, money: 15000, text: 'Limit +25, Uang +15000' },
      { level: 30, limit: 35, money: 30000, text: 'Limit +35, Uang +30000' },
      { level: 50, limit: 50, money: 75000, text: 'Limit +50, Uang +75000' },
      { level: 100, limit: 100, money: 150000, text: 'Limit +100, Uang +150000' }
    ]

    for (let reward of levelRewards) {
      if (before < reward.level && user.level >= reward.level) {
        user.limit = (user.limit || 0) + reward.limit
        user.money = (user.money || 0) + reward.money
        rewards.push(reward.text)
      }
    }

    if (before !== user.level) {
      let rewardText = rewards.length ? `\nBonus level: ${rewards.join(' | ')}` : ''
      await conn.reply(m.chat, `${name} Level Up!\n_${before}_ -> ${user.level}${rewardText}`.trim(), m);
    }
    // Mengirim gambar profil
    await conn.sendFile(m.chat, pp, 'profile.jpg', 'Ini foto profil kamu!', m);

    // Jeda agar pesan terlihat berurutan
    await new Promise(resolve => setTimeout(resolve, 2000));
    
  }
}

handler.help = ['levelup'];
handler.tags = ['xp'];
handler.command = /^levelup$/i;

export default handler;
function sort(property, ascending = true) {
  if (property) return (...args) => args[ascending & 1][property] - args[!ascending & 1][property]
  else return (...args) => args[ascending & 1] - args[!ascending & 1]
}

function toNumber(property, _default = 0) {
  if (property) return (a, i, b) => {
    return { ...b[i], [property]: a[property] === undefined ? _default : a[property] }
  }
  else return a => a === undefined ? _default : a
}

function enumGetKey(a) {
  return a.jid
}
