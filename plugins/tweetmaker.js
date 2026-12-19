/*
📌 Nama Fitur: Fake Tweet [ nyesuain jam ama hari dan pp nya ]
🏷️ Type : Plugin ESM
*/

import { renderTweet } from '../lib/social-cards.js'
import { imageFromUrl } from '../lib/maker-utils.js'

function formatDate() {
  const date = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Jakarta' }));
  const options = { month: 'long', day: 'numeric', year: 'numeric' };
  const formattedDate = date.toLocaleDateString('en-US', options);
  const hours = date.getHours();
  const minutes = date.getMinutes().toString().padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  const hour12 = hours % 12 || 12;
  const formattedTime = `${hour12}:${minutes} ${ampm}`;
  return { formattedTime, formattedDate };
}

const handler = async (m, { conn, args, usedPrefix, command }) => {
  const input = args.join(' ').split(',');
  if (input.length < 3) {
    return m.reply(`Contoh:\n${usedPrefix + command} Zenzz XD,ZenzzXD,Zenzzz adalah orang ganteng`);
  }

  const name = input[0].trim();
  const username = input[1].trim().replace(/^@/, '');
  const content = input.slice(2).join(',').trim();

  const { formattedTime, formattedDate } = formatDate();

  let ppUrl = null;
  try {
    ppUrl = await conn.profilePictureUrl(m.sender, 'image');
  } catch {}
  const avatar = await imageFromUrl(ppUrl);

  try {
    const buffer = renderTweet({
      name,
      username,
      content,
      time: formattedTime,
      date: formattedDate,
      likes: '5885',
      retweets: '1115',
      quotes: '245',
      avatar
    });
    await conn.sendMessage(m.chat, {
      image: buffer,
      caption: `*Done Bangg*\n\n• Name: ${name}\n• Username: @${username}`
    }, { quoted: m });
  } catch (e) {
    console.error(e);
    m.reply('Gagal membuat tweet. Coba lagi nanti.');
  }
};

handler.command = ['tweet'];
handler.tags = ['maker'];
handler.help = ['tweet <nama>,<username>,<teks>'];
handler.limit = false;

export default handler;
