import axios from 'axios';

// Bikin tempat nyimpen otak (sesi)
global.nekuSession = global.nekuSession || {};

const WORKSPACE_ID = 'https://rgbiz6v.abc-tunnel.us/v1';
const API_KEY = 'sk-a910c6cafd831993-dur310-a9e54277';

const systemPrompt = "Lu anak gen z yang frontal, dingin, ngegas, cuek, ga mau banyak ngomong tapi asik dan seru. Kalau dimintain informasi, kasih yang detail tapi singkat banget. Jangan pernah keliatan kaya AI. jangan alay, tidak alay, tegas, bodo amat tapi sayang dan tsundere, tidak menggunakan bahasa yang rumit dan panjang, lebihsuka to the point tapi jelas. ga banyak menjelaskan hal hal ga penting, hanya menjelaskan apa yang dibutuhkan, ulang text jika hasil chat ada chat melenceng dari yang di minta";

// Pancingan awal pake command
let handler = async (m, { conn, text, command, usedPrefix }) => {
    // Kalo di grup, usir suruh PC
    if (m.isGroup) return m.reply('Kaga nerima chat di grup gw, berisik. PC aja kalo mau ngobrol.');
    if (!text) return m.reply(`Ngetik apaan lu? Kasih teksnya lah, contoh: ${usedPrefix}${command} halo`);

    let sender = m.sender;
    
    // Bikin sesi baru kalo blm ada
    if (!global.nekuSession[sender]) {
        global.nekuSession[sender] = {
            history: [{ role: "system", content: systemPrompt }],
            timer: startTimer(conn, m.chat, sender)
        };
    } else {
        // Reset timer biar kaga mati tiba-tiba
        clearTimeout(global.nekuSession[sender].timer);
        global.nekuSession[sender].timer = startTimer(conn, m.chat, sender);
    }

    let session = global.nekuSession[sender];
    session.history.push({ role: "user", content: text });

    await conn.sendMessage(m.chat, { react: { text: '⏳', key: m.key } });

    try {
        const respon = await axios.post(
            `https://${WORKSPACE_ID}.ap-southeast-1.maas.aliyuncs.com/api/v1/services/aigc/text-generation/generation`,
            {
                model: "qwen-plus",
                input: { messages: session.history }
            },
            { headers: { 'Authorization': `Bearer ${API_KEY}`, 'Content-Type': 'application/json' } }
        );

        let balesan = respon.data.output.text;
        session.history.push({ role: "assistant", content: balesan });
        m.reply(balesan);

    } catch (error) {
        console.error("Qwen Error:", error?.response?.data || error.message);
        
        let errCode = error?.response?.data?.code;
        if (errCode === 'Arrears' || errCode === 'InvalidApiKey' || error?.response?.status === 402 || error?.response?.status === 403) {
            return m.reply('❌ Token/Kuota AI gw udah ludes njir. Beli limit dulu sono, gw mau turu.');
        }
        m.reply(`❌ Otak gw mampet njir. Error: ${error.message}`);
    }
};

// Buat nangkap obrolan lanjutan (reply bot tanpa command)
handler.before = async (m, { conn }) => {
    // Filter biar ga respon di grup, ga respon diri sendiri
    if (m.isGroup || m.isBaileys || m.fromMe || !m.text) return false;
    
    let sender = m.sender;
    let session = global.nekuSession[sender];

    // Kalo ga ada sesi obrolan, skip
    if (!session) return false;
    
    // Wajib ngereply pesen bot
    if (!m.quoted) return false;
    let isBot = m.quoted.fromMe || (m.quoted.sender && m.quoted.sender === conn.user.jid);
    if (!isBot) return false;
    
    // Abaikan kalo dia pake command (biar ga tabrakan sama fitur lain)
    if (m.text.match(/^[./#!]/)) return false; 

    clearTimeout(session.timer);
    session.timer = startTimer(conn, m.chat, sender);
    session.history.push({ role: "user", content: m.text });

    await conn.sendMessage(m.chat, { react: { text: '⏳', key: m.key } });

    try {
        const respon = await axios.post(
            `https://${WORKSPACE_ID}.ap-southeast-1.maas.aliyuncs.com/api/v1/services/aigc/text-generation/generation`,
            {
                model: "qwen-plus",
                input: { messages: session.history }
            },
            { headers: { 'Authorization': `Bearer ${API_KEY}`, 'Content-Type': 'application/json' } }
        );

        let balesan = respon.data.output.text;
        session.history.push({ role: "assistant", content: balesan });
        m.reply(balesan);

    } catch (error) {
        console.error("Qwen Error:", error?.response?.data || error.message);
        m.reply(`❌ Otak gw mampet njir. Cek console log lu.`);
    }
    return true;
};

// Fungsi timer mati otomatis
function startTimer(conn, chat, sender) {
    return setTimeout(() => {
        if (global.nekuSession[sender]) {
            delete global.nekuSession[sender];
            conn.sendMessage(chat, { text: `🔴 Udah 5 menit lu kaga ngomong. Sesi gw matiin, kalo mau ngobrol ketik .neku lagi.` }).catch(() => {});
        }
    }, 5 * 60 * 1000); // Ini 5 menit, bukan 30
}

// INI TRIGGernya UDAH GW GANTI JADI NEKU
handler.command = /^(neku)$/i;
export default handler;
