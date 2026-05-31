function findNewsletterInfo(message) {
    if (!message || typeof message !== 'object') return null
    const seen = new WeakSet()
    const stack = [message]

    while (stack.length) {
        const current = stack.pop()
        if (!current || typeof current !== 'object' || seen.has(current)) continue
        seen.add(current)

        if (current.forwardedNewsletterMessageInfo) return current.forwardedNewsletterMessageInfo
        if (current.newsletterJid || current.newsletterName) return {
            newsletterJid: current.newsletterJid,
            newsletterName: current.newsletterName
        }
        if (current.contextInfo?.forwardedNewsletterMessageInfo) return current.contextInfo.forwardedNewsletterMessageInfo
        if (current.messageContextInfo?.forwardedNewsletterMessageInfo) return current.messageContextInfo.forwardedNewsletterMessageInfo
        if (current.contextInfo?.quotedMessage) stack.push(current.contextInfo.quotedMessage)
        if (current.messageContextInfo) stack.push(current.messageContextInfo)
        if (current.ephemeralMessage?.message) stack.push(current.ephemeralMessage.message)

        for (const key of Object.keys(current)) {
            const value = current[key]
            if (value && typeof value === 'object') stack.push(value)
        }
    }
    return null
}

let handler = async (m, { conn }) => {
    let newsletterInfo = findNewsletterInfo(m.quoted?.message) || findNewsletterInfo(m.quoted?.contextInfo) || findNewsletterInfo(m.quoted) || findNewsletterInfo(m.message) || findNewsletterInfo(m.contextInfo) || findNewsletterInfo(m.msg) || findNewsletterInfo(m)

    // Jika tidak ketemu di pesan reply, coba cek apakah pesan aslinya langsung yang merupakan terusan Saluran
    if (!newsletterInfo) {
        newsletterInfo = findNewsletterInfo(m.contextInfo) || findNewsletterInfo(m.message) || findNewsletterInfo(m)
    }

    if (!newsletterInfo) {
        console.log('cekid debug:', {
            quote: !!m.quoted,
            quotedKeys: m.quoted ? Object.keys(m.quoted) : null,
            quotedMessageKeys: m.quoted?.message ? Object.keys(m.quoted.message) : null,
            messageKeys: m.message ? Object.keys(m.message) : null,
            contextInfoKeys: m.contextInfo ? Object.keys(m.contextInfo) : null,
            hasMsg: !!m.msg
        })
    }

    // 3. Jika tetap tidak mendeteksi data Saluran, kirim petunjuk
    if (!newsletterInfo) {
        let petunjuk = `📌 *Caranya belum tepat, silakan ikuti langkah ini:*\n\n` +
                       `1. Buka Saluran/Channel WhatsApp kamu.\n` +
                       `2. *Forward* (teruskan) salah satu pesan dari sana ke chat bot.\n` +
                       `3. *Balas/Reply* pesan hasil terusan tersebut dengan mengetik: *.cekid*`;
        return m.reply(petunjuk);
    }

    // 4. Jika berhasil mendeteksi, tampilkan ID Saluran
    let teks = `📢 *BERHASIL MENDAPATKAN ID SALURAN* 📢\n\n` +
               `• *Nama Saluran :* ${newsletterInfo.newsletterName || 'Tidak tersedia'}\n` +
               `• *ID Saluran   :* \`${newsletterInfo.newsletterJid || 'Tidak tersedia'}\`\n\n` +
               `👉 _Silakan salin ID di atas untuk dimasukkan ke script bot kamu._`;

    m.reply(teks);
};

handler.help = ['cekid'];
handler.tags = ['owner'];
handler.command = ['cekid', 'getidchannel'];
handler.owner = true;

export default handler;