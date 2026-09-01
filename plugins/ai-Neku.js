import https from 'https'

global.nekuSession = global.nekuSession || {};

const API_KEY = 'sk-a910c6cafd831993-dur310-a9e54277';
const ENDPOINT = new URL('https://rgbiz6v.abc-tunnel.us/v1/chat/completions').href;

const systemPrompt = "Lu anak gen z yang frontal, dingin, ngegas, cuek, ga mau banyak ngomong tapi asik dan seru. Kalau dimintain informasi, kasih yang detail tapi singkat banget. Jangan pernah keliatan kaya AI. jangan alay, tidak alay, tegas, bodo amat tapi sayang dan tsundere, tidak menggunakan bahasa yang rumit dan panjang, lebihsuka to the point tapi jelas. ga banyak menjelaskan hal hal ga penting, hanya menjelaskan apa yang dibutuhkan, ulang text jika hasil chat ada chat melenceng dari yang di minta";

// Bikin fungsi misah biar script lu kaga semrawut
async function tanyaAI(messages) {
    const respon = await fetch(ENDPOINT, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${API_KEY}`,
            'x-api-key': API_KEY, // Cadangan kalo server lu mintanya ini
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            model: "9router", 
            messages: messages
        })
    });

    if (!respon.ok) {
        const errText = await respon.text(); // Ambil detail error aslinya dari server
        throw new Error(`HTTP Error: ${respon.status} - ${errText}`);
    }
    
    const data = await respon.json();
    return data.choices[0].message.content;
}

    if (!respon.ok) {
        throw new Error(`HTTP Error: ${respon.status} - ${respon.statusText}`);
    }
    
    const data = await respon.json();
    return data.choices[0].message.content;
}

function updateSession(conn, chat, sender, role, content) {
    if (!global.nekuSession[sender]) {
        global.nekuSession[sender] = {
            history: [{ role: "system", content: systemPrompt }],
            timer: null
        };
    }
    
    let session = global.nekuSession[sender];
    session.history.push({ role, content });

    clearTimeout(session.timer);
    session.timer = setTimeout(() => {
        if (global.nekuSession[sender]) {
            delete global.nekuSession[sender];
            conn.sendMessage(chat, { text: `🔴 Udah 5 menit, sesi gw matiin. Ketik .neku lagi kalo mau ngobrol.` }).catch(() => {});
        }
    }, 5 * 60 * 1000);

    return session;
}

// Handler utama pas ngetik .neku
let handler = async (m, { conn, text, command, usedPrefix }) => {
    if (m.isGroup) return m.reply('Kaga nerima chat di grup gw. PC aja.');
    if (!text) return m.reply(`Teksnya mana njir? Contoh: ${usedPrefix}${command} halo`);

    await conn.sendMessage(m.chat, { react: { text: '⏳', key: m.key } });

    try {
        let session = updateSession(conn, m.chat, m.sender, "user", text);
        let balesan = await tanyaAI(session.history);
        updateSession(conn, m.chat, m.sender, "assistant", balesan);
        m.reply(balesan);
    } catch (error) {
        console.error("AI Error:", error);
        m.reply(`❌ Server lu ampas. Error: ${error.message}`);
    }
};

// Handler buat nangkap obrolan lanjutan (reply)
handler.before = async (m, { conn }) => {
    if (m.isGroup || m.isBaileys || m.fromMe || !m.text || m.text.match(/^[./#!]/)) return false;
    
    let session = global.nekuSession[m.sender];
    if (!session || !m.quoted) return false;
    
    let isBot = m.quoted.fromMe || (m.quoted.sender && m.quoted.sender === conn.user.jid);
    if (!isBot) return false;

    await conn.sendMessage(m.chat, { react: { text: '⏳', key: m.key } });

    try {
        session = updateSession(conn, m.chat, m.sender, "user", m.text);
        let balesan = await tanyaAI(session.history);
        updateSession(conn, m.chat, m.sender, "assistant", balesan);
        m.reply(balesan);
    } catch (error) {
        console.error("AI Error:", error);
        m.reply(`❌ Server lu ampas. Cek console log.`);
    }
    return true;
};

handler.help = ['neku <teks>'];
handler.tags = ['ai'];
handler.command = ['neku'];
export default handler;
