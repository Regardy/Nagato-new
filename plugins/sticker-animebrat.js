/*
# Fitur : Sticker Animebrat
# Type : Plugins ESM
*/

import { sticker } from '../lib/sticker.js'
import { renderBrat } from '../lib/brat.js'

const handler = async (m, { conn, text }) => {
    if (!text) return m.reply('Masukkan teks untuk stiker.');

    try {
        const imageBuffer = renderBrat(text, { anime: true });
        const webpBuffer = await sticker(imageBuffer, false, global.stickpack, global.stickauth);
        await conn.sendMessage(m.chat, {
            sticker: webpBuffer
        }, { quoted: m });
    } catch (e) {
        console.error(e);
        m.reply('Terjadi kesalahan saat membuat stiker.');
    }
};

handler.command = ['animebrat'];
handler.help = ['animebrat <teks>'];
handler.tags = ['sticker'];
handler.limit = true

export default handler;
