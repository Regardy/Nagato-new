let handler = async (m, { conn, text, args, command }) => {
  conn.duel = conn.duel || [];
  
  // 1. Ambil JID target (dari tag atau ketik nomor)
  let who = m.mentionedJid && m.mentionedJid[0]
    ? m.mentionedJid[0]
    : args[0]
    ? args[0].replace(/[@ .+-]/g, '').replace(' ', '') + '@s.whatsapp.net'
    : null;

  // Mengambil data penantang (user)
  let user = global.db.data.users[m.sender];
  if (!user) return m.reply('Data kamu belum terdaftar di database bot!');

  let __timers = new Date() - (user.lastduel || 0);
  let _timers = 300000 - __timers;
  let timers = clockString(_timers);

  // --- LOGIKA UTAMA: PERINTAH .DUEL ---
  if (/duel/.test(command)) {
    if (!who) return m.reply('Tag seseorang yang ingin diajak duel!');
    if (who === m.sender) return m.reply('Kamu tidak bisa mengajak duel dirimu sendiri!');
    
    // Proteksi jika target belum ada di database, otomatis daftarkan (Biagar ga kosong/{})
    if (!global.db.data.users[who]) {
      global.db.data.users[who] = {
        money: 0,
        exp: 0,
        lastduel: 0
      };
    }

    if (new Date() - (user.lastduel || 0) < 300000) {
      return conn.reply(m.chat, `Kamu sudah lelah berduel! Tunggu selama ${timers}`, m);
    }

    // Simpan data duel berbentuk Object agar jelas siapa menantang siapa
    // Format: { penantang: JID_A, ditantang: JID_B }
    conn.duel.push({ penantang: m.sender, ditantang: who });

    let message = `@${m.sender.split('@')[0]} mengajak duel @${who.split('@')[0]}\n\nBalas dengan *gass* untuk menerima atau *skip* untuk menolak.`;
    return conn.reply(m.chat, message, m, { mentions: [m.sender, who] });
  }

  // --- LOGIKA UTAMA: PERINTAH .GASS ---
  if (/gass/.test(command)) {
    // Cari apakah ada sesi duel di grup ini dimana m.sender adalah pihak yang DITANTANG
    let sesi = conn.duel.find(d => d.ditantang === m.sender);
    if (!sesi) return m.reply('Kamu tidak sedang diajak duel oleh siapapun!');

    let musuhJid = sesi.penantang;
    let enemy = global.db.data.users[musuhJid]; // Data si penantang

    user.lastduel = new Date() * 1;
    if (enemy) enemy.lastduel = new Date() * 1;

    let Aku = Math.floor(Math.random() * 101); // Poin yang nerima (.gass)
    let Kamu = Math.floor(Math.random() * 81); // Poin penantang

    if (Aku > Kamu) {
      user.money = (user.money || 0) + 900;
      if (enemy) enemy.money = Math.max(0, (enemy.money || 0) - 900);
      conn.reply(m.chat, `@${m.sender.split('@')[0]} Menang duel melawan @${musuhJid.split('@')[0]}!\n*Hadiah:*\n+Rp.900`, m, { mentions: [m.sender, musuhJid] });
    } else if (Aku < Kamu) {
      user.money = Math.max(0, (user.money || 0) - 450);
      if (enemy) enemy.money = (enemy.money || 0) + 450;
      conn.reply(m.chat, `@${m.sender.split('@')[0]} Kalah duel melawan @${musuhJid.split('@')[0]}!\n*Hadiah untuk @${musuhJid.split('@')[0]}:*\n+Rp.450`, m, { mentions: [m.sender, musuhJid] });
    } else {
      user.money = (user.money || 0) + 250;
      if (enemy) enemy.money = (enemy.money || 0) + 250;
      conn.reply(m.chat, `Duel antara @${m.sender.split('@')[0]} dan @${musuhJid.split('@')[0]} SERI!\n*Hadiah:*\n+Rp.250 untuk masing-masing.`, m, { mentions: [m.sender, musuhJid] });
    }

    // Hapus sesi duel setelah selesai
    conn.duel = conn.duel.filter(d => d.ditantang !== m.sender);
  }

  // --- LOGIKA UTAMA: PERINTAH .SKIP ---
  if (/skip/.test(command)) {
    let sesi = conn.duel.find(d => d.ditantang === m.sender || d.penantang === m.sender);
    if (!sesi) return m.reply('Kamu tidak memiliki undangan duel aktif.');

    let lawan = sesi.ditantang === m.sender ? sesi.penantang : sesi.ditantang;
    conn.reply(m.chat, `@${m.sender.split('@')[0]} membatalkan/menolak ajakan duel dengan @${lawan.split('@')[0]}.`, m, { mentions: [m.sender, lawan] });
    
    // Hapus sesi duel
    conn.duel = conn.duel.filter(d => d.penantang !== sesi.penantang);
  }
};

handler.help = ['duel'];
handler.tags = ['rpg'];
handler.command = /^(duel|gass|skip)$/i;
handler.group = true;

export default handler;

function clockString(ms) {
  let d = isNaN(ms) ? '--' : Math.floor(ms / 86400000);
  let h = isNaN(ms) ? '--' : Math.floor(ms / 300000) % 24;
  let m = isNaN(ms) ? '--' : Math.floor(ms / 60000) % 60;
  let s = isNaN(ms) ? '--' : Math.floor(ms / 1000) % 60;
  return `${m} Menit ${s} Detik`;
}