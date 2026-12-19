import fs from 'fs'

let timeout = 60000
let poin = 4999

const normalize = s => String(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim()

let handler = async (m, { conn, usedPrefix, command }) => {
  conn.game = conn.game || {}
  const id = "tebakff-" + m.chat

  if (command === "tebakff") {
    if (id in conn.game)
      return m.reply("Masih ada soal yang belum terjawab!")

    let src = JSON.parse(fs.readFileSync('./json/tebakff.json', 'utf-8'))
    const data = src[Math.floor(Math.random() * src.length)]

    const answer = data.jawaban.trim().toLowerCase()
    const clue = data.deskripsi || "Tidak ada deskripsi."

    const caption = `
🔥 *TEBAK KARAKTER FREE FIRE*

Tebak nama karakter dari clue berikut!
Clue: *${clue}*

Timeout: *${timeout / 1000} detik*
Ketik *${usedPrefix}whoff* untuk bantuan
Bonus: ${poin} XP
`.trim()

    let msg = await m.reply(caption)

    conn.game[id] = [
      msg,
      { answer, alias: data.alias || [] },
      poin,
      setTimeout(() => {
        if (conn.game[id]) {
          conn.reply(
            m.chat,
            `⏳ *Waktu habis!*\nJawabannya adalah: *${answer.toUpperCase()}*`,
            conn.game[id][0]
          )
          delete conn.game[id]
        }
      }, timeout)
    ]
  }

  if (command === "whoff") {
    if (!(id in conn.game)) return m.reply("Tidak ada game aktif.")

    let ans = conn.game[id][1].answer
    let hint = ans[0] + "_".repeat(Math.max(ans.length - 2, 1)) + ans.slice(-1)

    return m.reply(`🧩 *Hint:* ${hint}`)
  }
}

handler.all = async function (m) {
  const id = "tebakff-" + m.chat
  if (!(id in this.game)) return

  let text = normalize(m.text)
  if (!text) return

  let data = this.game[id][1]
  let candidates = [data.answer, ...(data.alias || [])].map(normalize).filter(Boolean)

  if (candidates.some(a => text === a || text.includes(a))) {
    clearTimeout(this.game[id][3])
    this.reply(
      m.chat,
      `🎉 *Benar!* Karakter tersebut adalah *${data.answer.toUpperCase()}*`,
      this.game[id][0]
    )
    delete this.game[id]
  }
}

handler.help = ["tebakff"]
handler.tags = ["game"]
handler.command = /^(tebakff|whoff)$/i
handler.limit = false
handler.game = true

export default handler
