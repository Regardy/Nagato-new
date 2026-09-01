import axios from 'axios';

global.nekuSession = global.nekuSession || {};

const API_KEY = 'sk-a910c6cafd831993-dur310-a9e54277';
const ENDPOINT = 'rgbiz6v.abc-tunnel.us/v1/chat/completions';

const systemPrompt = "Lu anak gen z yang frontal, dingin, ngegas, cuek, ga mau banyak ngomong tapi asik dan seru. Kalau dimintain informasi, kasih yang detail tapi singkat banget. Jangan pernah keliatan kaya AI. jangan alay, tidak alay, tegas, bodo amat tapi sayang dan tsundere, tidak menggunakan bahasa yang rumit dan panjang, lebihsuka to the point tapi jelas. ga banyak menjelaskan hal hal ga penting, hanya menjelaskan apa yang dibutuhkan, ulang text jika hasil chat ada chat melenceng dari yang di minta";

let handler = async (m, { conn, text, command, usedPrefix }) => {
    if (m.isGroup) return m.reply('Kaga nerima chat di grup gw. PC aja.');
    if (!text) return m.reply(`Teksnya mana njir? Contoh: ${usedPrefix}${command} halo`);

    let sender = m.sender;
    
    if (!global.nekuSession[sender]) {
        global.nekuSession[sender] = {
            history: [{ role: "system", content: systemPrompt }],
            timer: startTimer(conn, m.chat, sender)
        };
    } else {
        clearTimeout(global.nekuSession[sender].timer);
        global.nekuSession[sender].timer = startTimer(conn, m.chat, sender);
    }

    let session = global.nekuSession[sender];
    session.history.push({ role: "user", content: text });

    await conn.sendMessage(m.chat, { react: { text: '⏳', key: m.key } });

    try {
        const respon = await axios.post(ENDPOINT, {
            model: "9router", // GANTI INI KALO SERVER LU MINTA NAMA MODEL SPESIFIK
            messages: session.history
        }, { 
            headers: { 
                'Authorization': `Bearer ${API_KEY}`, 
                'Content-Type': 'application/json' 
            } 
        });

        let balesan = respon.data.choices[0].message.content;
        session.history.push({ role: "assistant", content: balesan });
        m.reply(balesan);

    } catch (error) {
        console.error("AI Error:", error?.response?.data || error.message);
        m.reply(`❌ Server lu ampas. Error: ${error.message}`);
    }
};

handler.before = async (m, { conn }) => {
    if (m.isGroup || m.isBaileys || m.fromMe || !m.text) return false;
    
    let sender = m.sender;
    let session = global.nekuSession[sender];

    if (!session || !m.quoted) return false;
    
    let isBot = m.quoted.fromMe || (m.quoted.sender && m.quoted.sender === conn.user.jid);
    if (!isBot) return false;
    if (m.text.match(/^[./#!]/)) return false; 

    clearTimeout(session.timer);
    session.timer = startTimer(conn, m.chat, sender);
    session.history.push({ role: "user", content: m.text });

    await conn.sendMessage(m.chat, { react: { text: '⏳', key: m.key } });

    try {
        const respon = await axios.post(ENDPOINT, {
            model: "9router", // GANTI INI JUGA KALO PERLU
            messages: session.history
        }, { 
            headers: { 
                'Authorization': `Bearer ${API_KEY}`, 
                'Content-Type': 'application/json' 
            } 
        });

        let balesan = respon.data.choices[0].message.content;
        session.history.push({ role: "assistant", content: balesan });
        m.reply(balesan);

    } catch (error) {
        console.error("AI Error:", error?.response?.data || error.message);
        m.reply(`❌ Server lu ampas. Cek console log.`);
    }
    return true;
};

function startTimer(conn, chat, sender) {
    return setTimeout(() => {
        if (global.nekuSession[sender]) {
            delete global.nekuSession[sender];
            conn.sendMessage(chat, { text: `🔴 Udah 5 menit, sesi gw matiin. Ketik .neku lagi kalo mau ngobrol.` }).catch(() => {});
        }
    }, 5 * 60 * 1000); 
}

handler.help = ['neku <teks>'];
handler.tags = ['ai'];
handler.command = ['neku'];
export default handler;
