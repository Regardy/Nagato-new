import { transactUser } from '../lib/user-service.js';

let handler = m => m;

handler.before = async function (m) {
    if (m.isGroup) return;

    const user = await transactUser(m.userJid, user => {
        if (user.banned !== true) return { cancelled: true };
        const now = Date.now();
        if (!user.lastNotified || now - user.lastNotified > 86400000) {
            user.lastNotified = now;
        } else {
            return { cancelled: true };
        }
    }, { createIfMissing: false });
    if (!user || user.cancelled) return;

    const banReason = user.banReason || 'No reason provided.';
    await m.reply(`Sorry, your number has been blocked from using this bot.\n\nReason: ${banReason}`);
}

export default handler;
