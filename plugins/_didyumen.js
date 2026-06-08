import didyoumean from 'didyoumean'
import similarity from 'similarity'
import fs from 'fs'

// Ambang batas kemiripan minimal (30% agar lebih sensitif mendeteksi typo)
const MIN_SIMILARITY = 30 

let handler = m => m

handler.before = async function (m, { match, usedPrefix }) {
	if (!m.text) return

	if ((usedPrefix = (match[0] || '')[0])) {
		let noPrefix = m.text.slice(usedPrefix.length).trim()
		if (!noPrefix) return

		// Ambil kata perintah pertamanya saja
		let commandFirstWord = noPrefix.split(' ')[0].toLowerCase()

		// JALUR TOL: Jika handler.js sudah sukses mencocokkan command valid, langsung stop!
		if (m.command || global.plugins[m.plugin]) return

		// KUMPULKAN ALIAS DAFTAR COMMAND
		let alias = Object.values(global.plugins)
			.filter(v => v && !v.disabled)
			.flatMap(v => {
				let cmdArray = []
				if (v.command) {
					if (Array.isArray(v.command)) cmdArray = [...cmdArray, ...v.command]
					else if (typeof v.command === 'string') cmdArray.push(v.command)
				}
				if (v.help) {
					if (Array.isArray(v.help)) cmdArray = [...cmdArray, ...v.help]
					else if (typeof v.help === 'string') cmdArray.push(v.help)
				}
				return cmdArray
			})
			.filter(Boolean)
			.map(v => v.toLowerCase())

		let allCommands = [...new Set(alias)]
		if (!allCommands.length) return

		if (allCommands.includes(commandFirstWord)) return

		// PROSES COCOKAN MENGGUNAKAN DIDYOUMEAN
		didyoumean.threshold = 0.7
		let mean = didyoumean(commandFirstWord, allCommands)
		if (!mean) return

		// HITUNG PRESENTASE KEMIRIPAN STRING
		let sim = similarity(commandFirstWord, mean)
		let similarityPercentage = Math.round(sim * 100)

		// Tolak jika tingkat kemiripan terlalu rendah
		if (similarityPercentage < MIN_SIMILARITY) return

		// PRINT KE TERMINAL PANEL UNTUK BUKTI DATA MASUK
		console.log(`[DIDYOUMEAN] User mengetik: ${commandFirstWord} | Diduga: ${mean} (${similarityPercentage}%)`)

		if (commandFirstWord !== mean) {
			let text = `
❏ Apakah maksudmu command ini?

❏ Command   : ${usedPrefix + mean}
❏ Kemiripan : ${similarityPercentage}%
`.trim()

			const urlA = 'https://tako.id/Regaa'
			const invisible = '\u200B'.repeat(400)

			try {
				await this.sendMessage(
					m.chat,
					{
						text: `${urlA}${invisible}\n${text}`,
						linkPreview: {
							'matched-text': urlA,
							title: 'Nagato MD',
							description: 'WhatsApp Multi Device Bot',
							previewType: 0,
							jpegThumbnail: fs.existsSync('./media/ihh.jpg') ? fs.readFileSync('./media/ihh.jpg') : null
						}
					},
					{ quoted: m }
				)
			} catch (err) {
				console.error('Gagal mengirim pesan didyoumean:', err)
			}
		}
	}
}

export default handler
