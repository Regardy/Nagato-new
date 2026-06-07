let handler = async (m, { conn }) => {
  let ryo = `
「 🌸 NAGATO 」

Ada apa...? Jangan sembarangan memanggil namaku jika tidak ada urusan mendesak. 🙄
Tapi... karena kau sudah telanjur berada di sini, aku akan memberimu izin. Ketik *.menu* jika kau membutuhkan bantuanku.

(B-bukan berarti aku sengaja meluangkan waktu untukmu, ya! Aku hanya sedang senggang setelah patroli armada...) 🏯`

  await conn.sendMessage(
    m.chat,
    {
      text: ryo,
      contextInfo: global.adReply.contextInfo
    },
    {
      quoted: global.fstatus
    }
  )
}

handler.customPrefix = /^(tes|bot|nagato|naga|test)$/i
handler.command = new RegExp

export default handler