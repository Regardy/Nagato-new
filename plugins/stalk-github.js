import axios from "axios"

let handler = async (m, { conn, args }) => {
  try {
    if (!args[0]) return m.reply("❌ Masukkan username GitHub!\nContoh: .ghstalk manzxy")

    const username = args[0]
    const headers = {
      'User-Agent': 'NagatoBot',
      'Accept': 'application/vnd.github+json'
    }
    if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`

    let u
    try {
      const { data } = await axios.get(
        `https://api.github.com/users/${encodeURIComponent(username)}`,
        { headers, timeout: 20000 }
      )
      u = data
    } catch (e) {
      if (e.response?.status === 404) return m.reply("❌ User GitHub tidak ditemukan")
      if (![403, 429].includes(e.response?.status)) throw e

      const { data } = await axios.get(
        `https://ungh.cc/users/${encodeURIComponent(username)}`,
        { headers: { 'User-Agent': 'Mozilla/5.0' }, timeout: 20000 }
      )
      const f = data?.user
      if (!f) return m.reply("❌ User GitHub tidak ditemukan")
      u = {
        login: f.username,
        name: f.name,
        bio: '',
        company: '',
        location: '',
        blog: '',
        public_repos: '-',
        public_gists: '-',
        followers: '-',
        following: '-',
        created_at: null,
        updated_at: null,
        html_url: `https://github.com/${f.username}`,
        avatar_url: f.avatar
      }
    }

    const teks = `
🐙 *GITHUB STALKER*

👤 Username : ${u.login}
📛 Nama     : ${u.name || "-"}
📝 Bio      : ${u.bio || "-"}
🏢 Company  : ${u.company || "-"}
🌍 Lokasi   : ${u.location || "-"}
🔗 Blog     : ${u.blog || "-"}
📂 Repo     : ${u.public_repos}
📄 Gists    : ${u.public_gists}
👥 Followers: ${u.followers}
➡️ Following: ${u.following}
🕒 Dibuat   : ${u.created_at ? new Date(u.created_at).toLocaleString("id-ID") : "-"}
🔄 Update   : ${u.updated_at ? new Date(u.updated_at).toLocaleString("id-ID") : "-"}

🔗 ${u.html_url}
`.trim()

    try {
      await conn.sendMessage(
        m.chat,
        {
          image: { url: u.avatar_url },
          caption: teks
        },
        { quoted: m }
      )
    } catch {
      await conn.sendMessage(m.chat, { text: teks }, { quoted: m })
    }

  } catch (e) {
    console.error(e)
    m.reply("❌ Gagal mengambil data GitHub")
  }
}

handler.help = ["ghstalk <username>"]
handler.tags = ["stalk"]
handler.command = /^ghstalk$/i

export default handler
