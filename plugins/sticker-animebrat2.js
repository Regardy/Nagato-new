/*
- Fitur: BratAnime
- info: Generate Brat Version Anime
- Type: Plugins ESM
*/

import { sticker } from '../lib/sticker.js';
import { renderBrat } from '../lib/brat.js';

let handler = async (m, { conn, text, usedPrefix, command }) => {
    if (m.quoted && m.quoted.text) {
        text = m.quoted.text || 'hai';
    } else if (!text) {
        return m.reply('Reply atau masukkan teks');
    }

    try {
        await m.reply('Tunggu Sebentar Kak🕒');
        const imageBuffer = renderBrat(text, { anime: true });
        const stiker = await sticker(imageBuffer, false, global.stickpack, global.stickauth);
        if (stiker) await conn.sendFile(m.chat, stiker, 'animebrat.webp', '', m);
    } catch (e) {
        console.error(e);
        m.reply('Terjadi kesalahan, coba lagi nanti!');
    }
};

handler.help = ['animebrat2'];
handler.tags = ['sticker'];
handler.command = /^(animebrat2)$/i;
handler.limit = true;
handler.onlyprem = true;

export default handler;
