import { peekUser } from '../lib/user-service.js';

const handler = async (m, { conn, text, groupMetadata }) => {
  const snapshots = new Map();
  for (const participant of groupMetadata.participants) {
    const who = participant.id;
    let userJid = who === m.sender ? m.userJid : conn.decodeJid(who);
    if (who !== m.sender && userJid?.endsWith('@lid')) {
      const resolved = await conn.findUserId(userJid).catch(() => null);
      const phoneNumber = conn.decodeJid(resolved?.phoneNumber);
      if (/^\d+@s\.whatsapp\.net$/.test(phoneNumber || '')) userJid = phoneNumber;
    }
    const snapshot = /^\d+@(s\.whatsapp\.net|lid)$/.test(userJid || '')
      ? await peekUser(userJid, { withEntitlement: true }) : null;
    snapshots.set(who, snapshot?.user);
  }
  await conn.sendPresenceUpdate("composing", m.chat);
  const now = new Date().toLocaleString("en-US", {
      timeZone: "Asia/Jakarta",
    }),
    milliseconds = new Date(now).getTime();
  let member = groupMetadata.participants.map((v) => v.id);
  if (text) pesan = text;
  else
    var pesan =
      "Harap aktif di grup karena akan ada pembersihan member setiap saat";
  var sum;
  sum = member.length;
  var total = 0,
    sider = [];
  for (let i = 0; i < sum; i++) {
    let users = m.isGroup
      ? groupMetadata.participants.find((u) => u.id === member[i])
      : {};
    const user = snapshots.get(member[i]);
    !(
      void 0 === user ||
      1 * milliseconds - user.lastseen > 6048e5
    ) ||
      users.isAdmin ||
      users.isSuperAdmin ||
      (void 0 !== user
        ? !0 === user.banned &&
          (total++, sider.push(member[i]))
        : (total++, sider.push(member[i])));
  }
  if (0 === total)
    return await conn.reply(m.chat, "*Digrup ini tidak terdapat sider.*", m);
  await conn.reply(
    m.chat,
    `*${total}/${sum}* anggota grup *${conn.getName(m.chat)}* adalah sider dengan alasan :\n1. Tidak aktif selama lebih dari 7 hari\n2. Baru join tetapi tidak pernah nimbrung\n\n_“${pesan}”_\n\n*LIST SIDER :*\n${sider.map((v) => "  ○ @" + v.replace(/@.+/, void 0 === snapshots.get(v) ? " Sider " : " Off " + msToDate(1 * milliseconds - snapshots.get(v).lastseen))).join("\n")}`,
    m,
    {
      contextInfo: {
        mentionedJid: sider,
      },
    },
  );
};
(handler.help = ["gcsider"]),
  (handler.tags = ["group"]),
  (handler.command = /^(gcsider|sider|getsider)$/i),
  (handler.group = !0),
  (handler.admin = !0);
export default handler;
const more = String.fromCharCode(8206),
  readMore = more.repeat(4001);

function msToDate(ms) {
  let d = isNaN(ms) ? "--" : Math.floor(ms / 864e5),
    h = isNaN(ms) ? "--" : Math.floor(ms / 36e5) % 24,
    m = isNaN(ms) ? "--" : Math.floor(ms / 6e4) % 60;
  isNaN(ms) || Math.floor(ms / 1e3);
  return 0 === d && 0 === h && 0 === m
    ? "Baru Saja"
    : [d, "H ", h, "J "].map((v) => v.toString().padStart(2, 0)).join("");
}
