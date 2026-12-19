/*
📌 Nama Fitur: quote maker
🏷️ Type : Plugin ESM
*/

import { renderQuote } from '../lib/social-cards.js'
import { imageFromUrl } from '../lib/maker-utils.js'

const handler = async (m, { conn, text }) => {
  const defaultSignature = '@ZenzzXD';
  const name = m.name || m.pushName || 'User';

  if (!text) return m.reply(`Masukkan teks quote!\nContoh: *quote Hidup cuma sekali | https://example.com/pp.jpg*`);

  let [quoteText, ppUrl] = text.split('|').map(a => a.trim());
  if (!quoteText) return m.reply('Teks quote tidak boleh kosong.');
  if (ppUrl && !/^https?:\/\//.test(ppUrl)) return m.reply('URL foto profil tidak valid.');

  let avatarUrl = ppUrl;
  if (!avatarUrl) {
    avatarUrl = await conn.profilePictureUrl(m.sender, 'image').catch(() => null);
  }
  const avatar = await imageFromUrl(avatarUrl);

  try {
    const buffer = renderQuote({
      text: quoteText,
      name,
      signature: defaultSignature,
      avatar
    });
    await conn.sendMessage(m.chat, {
      image: buffer,
      caption: `kata kata hari ini dari *${name}*`
    }, { quoted: m });
  } catch (e) {
    console.error(e);
    m.reply('Gagal mengambil gambar quote, coba lagi nanti.');
  }
};

handler.help = ['quote <teks> | <ppUrl>'];
handler.tags = ['quotes'];
handler.command = /^quote$/i;

export default handler;
