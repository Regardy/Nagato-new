global.nekuSession = global.nekuSession || {};
global.nekuGroupStatus = global.nekuGroupStatus || {}; 

const API_KEY = 'sk-a910c6cafd831993-dur310-a9e54277';
const ENDPOINT = 'https://rgbiz6v.abc-tunnel.us/v1/chat/completions';

// List model yang lu pake, kalo user ga masukin model, defaultnya yang pertama
const defaultModel = "ag/gemini-3.7-flash-medium";
const supportedModels = [
    "ag/gemini-3.7-flash-medium",
    "ag/gemini-3.6-flash-medium",
    "ag/gemini-3.6-flash-high",
    "openrouter/minimax/minimax-m3:free"
];

const systemPrompt = "Lu anak gen z yang frontal, dingin, ngegas, cuek, ga mau banyak ngomong tapi asik dan seru. Kalau dimintain informasi, kasih yang detail tapi singkat banget. Jangan pernah keliatan kaya AI. jangan alay, tidak alay, tegas, bodo amat tapi sayang dan tsundere, tidak menggunakan bahasa yang rumit dan panjang, lebihsuka to the point tapi jelas. ga banyak menjelaskan hal hal ga penting, hanya menjelaskan apa yang dibutuhkan, ulang text jika hasil chat ada chat melenceng dari yang di minta";

async function tanyaAI(messages, modelToUse) {
    const respon = await fetch(ENDPOINT, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${API_KEY}`,
            'HTTP-Referer': 'https://github.com/itsnekukl',
            'X-Title': 'NekuBot',
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            model: modelToUse || defaultModel, 
            messages: messages,
            stream: false 
        })
    });

    const rawText = await respon.text(); 

    if (!respon.ok) {
        throw new Error(`HTTP Error: ${respon.status} - ${rawText}`);
    }
    
    try {
        const data = JSON.parse(rawText);
        return data.choices[0].message.content;
    } catch (e) {
        console.error("ISI TEKS SAMPAH DARI SERVER LU:", rawText);
        throw new Error(`Server lu ngirim JSON cacat njir. Cek console log/terminal!`);
    }
}

function updateSession(conn, chat, sender, role, content) {
    if (!global.nekuSession[sender]) {
        global.nekuSession[sender] = {
            history: [{ role: "system", content: systemPrompt }],
            timer: null,
            model: defaultModel // Simpen model yang lagi dipake di sesi
        };
    }
    
    let session = global.nekuSession[sender];
    session.history.push({ role, content });

    clearTimeout(session.timer);
    session.timer = setTimeout(() => {
        if (global.nekuSession[sender]) {
            delete global.nekuSession[sender];
            conn.sendMessage(chat, { text: `🔴 Udah 15 menit, sesi gw matiin. Ketik .neku lagi kalo mau ngobrol.` }).catch(() => {});
        }
    }, 15 * 60 * 1000);

    return session;
}

let handler = async (m, { conn, text, command, usedPrefix, isAdmin, isOwner }) => {
    let chat = m.chat;

    if (m.isGroup && (text === 'on' || text === 'off')) {
        if (!isAdmin && !isOwner) return m.reply('Cuma admin atau owner yang bisa ngatur AI di grup ini, lu siapa njir?');
        global.nekuGroupStatus[chat] = (text === 'on');
        return m.reply(`🤖 AI udah di-${text === 'on' ? 'aktifin' : 'matiin'} buat grup ini.`);
    }

    if (m.isGroup && !global.nekuGroupStatus[chat]) {
        return m.reply('AI belom diaktifin di grup ini njir. Suruh admin ketik .neku on dulu.');
    }

    if (!text) return m.reply(`Teksnya mana njir?\n\nContoh biasa: ${usedPrefix}${command} halo\nContoh ganti model: ${usedPrefix}${command} openrouter/minimax/minimax-m3:free halo\n\nModel yg ada:\n${supportedModels.join('\n')}`);

    await conn.sendMessage(m.chat, { react: { text: '⏳', key: m.key } });

    try {
        // Cek apakah ada nama model di awal inputan user
        let args = text.split(" ");
        let firstWord = args[0];
        let chosenModel = defaultModel;
        let actualPrompt = text;

        if (supportedModels.includes(firstWord)) {
            chosenModel = firstWord;
            actualPrompt = args.slice(1).join(" "); // Buang nama model dari prompt aslinya
        }

        let session = updateSession(conn, m.chat, m.sender, "user", actualPrompt);
        session.model = chosenModel; // Update model di session
        
        let balesan = await tanyaAI(session.history, session.model);
        updateSession(conn, m.chat, m.sender, "assistant", balesan);
        m.reply(balesan);
    } catch (error) {
        console.error("AI Error:", error);
        m.reply(`❌ Server lu ampas. Error: ${error.message}`);
    }
};

handler.before = async (m, { conn }) => {
    if (m.isBaileys || m.fromMe || !m.text || m.text.match(/^[./#!]/)) return false;
    
    if (m.isGroup && !global.nekuGroupStatus[m.chat]) return false;
    
    let session = global.nekuSession[m.sender];
    if (!session || !m.quoted) return false;
    
    let isBot = m.quoted.fromMe || (m.quoted.sender && m.quoted.sender === conn.user.jid);
    if (!isBot) return false;

    await conn.sendMessage(m.chat, { react: { text: '⏳', key: m.key } });

    try {
        session = updateSession(conn, m.chat, m.sender, "user", m.text);
        
        // Pake model yang udah kesimpen di session sebelumnya
        let balesan = await tanyaAI(session.history, session.model);
        updateSession(conn, m.chat, m.sender, "assistant", balesan);
        m.reply(balesan);
    } catch (error) {
        console.error("AI Error:", error);
        m.reply(`❌ Server lu ampas. Cek console log.`);
    }
    return true;
};

handler.help = ['neku <model/teks/on/off>'];
handler.tags = ['ai'];
handler.command = ['neku'];
export default handler;
