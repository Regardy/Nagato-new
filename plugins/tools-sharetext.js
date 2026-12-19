/*
 • Fitur By Anomaki Team
 • Created : xyzan code
 • Share teks *(Plugins)*
 • Jangan Hapus Wm
 • https://whatsapp.com/channel/0029Vaio4dYC1FuGr5kxfy2l
*/

import axios from 'axios';

const handler = async (m, {
    conn,
    text
}) => {
    if (!text) throw 'Kasih teks yang mau dishare dong...';

    try {
        const link = await bikinLink(text);
        await conn.reply(m.chat, `Nih link teks lu: ${link}`, m);
    } catch (e) {
        await conn.reply(m.chat, `Waduh error: ${e.message || e}`, m);
    }
};

handler.help = ['shareteks teks'];
handler.tags = ['tools'];
handler.command = /^(shareteks|bagiteks)$/i;
handler.limit = true;

export default handler;

const bikinLink = async (teks) => {
    let token = global.telegraphToken;
    if (!token) {
        const account = await axios.post('https://api.telegra.ph/createAccount', new URLSearchParams({
            short_name: 'NagatoBot',
            author_name: 'Nagato Bot'
        }), { timeout: 20000 });
        token = account.data?.result?.access_token;
        if (!token) throw new Error('Gagal membuat akun telegra.ph');
        global.telegraphToken = token;
    }

    const page = await axios.post('https://api.telegra.ph/createPage', new URLSearchParams({
        access_token: token,
        title: (teks.split('\n')[0] || 'Shared Text').slice(0, 100),
        content: JSON.stringify([{ tag: 'p', children: [teks] }]),
        author_name: 'Nagato Bot'
    }), { timeout: 20000 });

    if (!page.data?.ok || !page.data.result?.path) {
        throw new Error(page.data?.error || 'Gagal membuat halaman telegra.ph');
    }

    return `https://telegra.ph/${page.data.result.path}`;
};
