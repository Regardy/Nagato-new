let handler = async (m, { conn }) => {
    // Ngambil target dari reply atau tag
    let who = m.quoted ? m.quoted.sender : m.mentionedJid && m.mentionedJid[0] ? m.mentionedJid[0] : ''
    
    if (!who) return m.reply('Tag atau reply chat orang yang mau lu jadiin admin kocak.')
    if (who === conn.user.jid) return m.reply('Ngapain promote gw, gw kan emang harusnya udah admin dari awal.')

    await conn.sendMessage(m.chat, { react: { text: '⏳', key: m.key } })

    try {
        // Eksekusi ngangkat pangkat
        await conn.groupParticipantsUpdate(m.chat, [who], 'promote')
        
        await conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } })
        m.reply('Done, u are admin sekarang.')
    } catch (e) {
        console.error(e)
        m.reply('❌ Gagal njir. Pastiin gw udah jadi admin grup dulu sebelum lu suruh ngangkat orang.')
    }
}

handler.help = ['promote @tag/reply']
handler.tags = ['group']
handler.command = /^(promote|naikadmin)$/i
handler.group = true
handler.admin = true // Cuma lu / admin doang yang bisa pake
handler.botAdmin = true // Bot wajib admin biar punya akses

export default handler