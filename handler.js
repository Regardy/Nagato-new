import { smsg } from './lib/simple.js';
import { generateWAMessageFromContent, proto } from '@itsliaaa/baileys'
import { format } from 'util';
import { fileURLToPath } from 'url';
import path from 'path';
import { unwatchFile, watchFile } from 'fs';
import chalk from 'chalk';

const isNumber = (x) => typeof x === 'number' && !isNaN(x);
const cleanJid = jid => {
  if (!jid) return ''
  if (typeof jid !== 'string') jid = String(jid)

  return jid
    .replace(/:\d+@/g, '@')
    .replace('@lid', '@s.whatsapp.net')
}

const sameUser = (a, b) => {
  a = cleanJid(a).split('@')[0]
  b = cleanJid(b).split('@')[0]
  return a && b && a === b
}

const findParticipant = (participants = [], jid = '') => {
  jid = cleanJid(jid)

  return participants.find(v => {
    let ids = [
      v.id,
      v.jid,
      v.lid,
      v.phoneNumber
    ].filter(Boolean).map(cleanJid)

    return ids.some(x => sameUser(x, jid))
  }) || {}
}

/**
 * Handle messages upsert
 * @param {import('@itsliaaa/baileys').BaileysEventMap<unknown>['messages.upsert']} chatUpdate
 */
export async function handler(chatUpdate) {
	if (!chatUpdate) return;
	this.pushMessage(chatUpdate.messages).catch(console.error);
	let m = chatUpdate.messages[chatUpdate.messages.length - 1];
	if (!m) return;
	if (global.db.data == null) await global.loadDatabase();
	try {
		m = smsg(this, m) || m;
		if (!m) return;

		// ==================
		// ❌ ANTI BUG
		// ==================
		if (m.chat === 'status@broadcast') return
		if (!m.message) return
		if (m.key.fromMe) return
		if (m.isBaileys) return

		// ========================================================
		// 🔓 BRUTE-FORCE EXTRACTOR TOMBOL MODERN (FIX NO-ERROR & NO-DOUBLE)
		// ========================================================
		try {
			const rawMsg = m.message;
			if (rawMsg && (rawMsg.buttonsResponseMessage || rawMsg.listResponseMessage || rawMsg.templateButtonReplyMessage || rawMsg.interactiveResponseMessage || m.mtype === 'InteractiveResponse')) {
				let buttonId = '';
				if (rawMsg.buttonsResponseMessage) {
					buttonId = rawMsg.buttonsResponseMessage.selectedButtonId;
				} else if (rawMsg.listResponseMessage) {
					buttonId = rawMsg.listResponseMessage.singleSelectReply?.selectedRowId;
				} else if (rawMsg.templateButtonReplyMessage) {
					buttonId = rawMsg.templateButtonReplyMessage.selectedId;
				} else {
					let targetBody = rawMsg.interactiveResponseMessage || rawMsg.interactiveResponse || m.msg;
					let nativeFlowBody = targetBody?.nativeFlowResponseMessage || targetBody?.nativeFlowInterfaceResponseMessage || rawMsg.interactiveResponseBody?.nativeFlowInterfaceResponseBody;
					let params = nativeFlowBody?.paramsJson || rawMsg.interactiveResponseBody?.nativeFlowInterfaceResponseBody?.selectedButtonId;
					
					if (params) {
						if (typeof params === 'string' && params.startsWith('{')) {
							buttonId = JSON.parse(params).id || JSON.parse(params).rowId || '';
						} else {
							buttonId = params;
						}
					}
				}

				// FIX: Hanya suntik m.text (Aman dari pembatasan getter Baileys)
				if (buttonId) {
					m.text = buttonId;
					m.isCommand = true;
				}
			}
		} catch (err) {
			console.error('Gagal bypass parsing tombol di handler:', err);
		}
		// ==================
		// 📊 RE-MAPPING SENDER (ANTIDOTE FOR LID & NaN BUG)
		// ==================
		let JID_USER = m.sender
		if (m.sender && (m.sender.endsWith('@lid') || m.sender.startsWith('1735'))) {
			const resolved = await this.findUserId(m.sender).catch(() => null)
			if (resolved && resolved.phoneNumber) {
				JID_USER = resolved.phoneNumber.split('@')[0] + '@s.whatsapp.net'
			}
		}
        
		// ==================
		// 👑 OWNER SYSTEM
		// ==================
		const isROwner = [this.decodeJid(this.user.id), ...global.owner.map(([id]) => id + '@s.whatsapp.net')]
		  .map(v => v.replace(/[^0-9]/g, '') + '@s.whatsapp.net')
		  .includes(JID_USER)

		const isOwner = isROwner || m.fromMe
		const isMods = isOwner || global.mods?.some(v => JID_USER.includes(v))

		// ==================
		// 📊 DATABASE INIT
		// ==================
		global.db.data.users[JID_USER] ||= { premiumTime: 0, limit: 10, lastWarn: 0, level: 0, exp: 0, role: 'Newbie' }
		global.db.data.chats[m.chat] ||= {}

		let userData = global.db.data.users[JID_USER]

		if (isNaN(userData.limit)) userData.limit = 10;
		if (isNaN(userData.exp)) userData.exp = 0;
		if (isNaN(userData.level)) userData.level = 0;
		if (!userData.role) userData.role = 'Newbie';

		// ==================
		// 🧠 BASIC INFO
		// ==================
		const isGroup = m.key?.remoteJid?.endsWith('@g.us')

		// ==================
		// 💎 PREMIUM
		// ==================
		const isPrems = isROwner || userData.premiumTime > 0

		// ==================
		// 🚫 SKIP STATUS / STORY
		// ==================
		const isStatus = m.key?.remoteJid === 'status@broadcast' || m.key?.participant === 'status@broadcast'
		if (isStatus) return

		// =======================================================
		// 🔓 PRIVATE CHAT UNLOCKED (SINKRONISASI COUPLING TOMBOL)
		// =======================================================
		const prefix = /^[.!#/$]/

		if (!isGroup) {
			const body = typeof m.text === 'string' ? m.text.trim() : ''
			// Jika terdeteksi isCommand dari tombol interaktif, bypass validasi prefix mentah chat pribadi
			if (!m.isCommand) {
				if (!prefix.test(body)) return
				const cmd = body.slice(1).trim()
				if (!cmd) return
			}
		}

		// ==================
		// 🚫 GC / PC ONLY OPTIONS
		// ==================
		if (global.opts?.gconly && !isGroup) return
		if (global.opts?.pconly && isGroup) return

		// ==================
		// ⚙️ EXP LIMIT
		// ==================
		m.exp = 0;
		m.limit = false;

		if (m.sender.endsWith('@broadcast') || m.sender.endsWith('@newsletter')) return;
		
		// ==================
		// 🗃️ DATABASE CONNECT
		// ==================
		const DatabaseConnection = (await import(`./lib/database.js?v=${Date.now()}`)).default;

		this.conn = this;
		m.conn = this;

		if (!m.chat) m.chat = m.key?.remoteJid || '';
		if (!m.sender) m.sender = JID_USER || '';

		try {
			await new DatabaseConnection(m, this);
		} catch (err) {
			if (err instanceof TypeError && err.message.includes('endsWith')) {
				try {
					await new DatabaseConnection(m);
				} catch (innerErr) {
					await new DatabaseConnection();
				}
			} else {
				console.error('Database Inisialisasi Error:', err);
			}
		}

		if (typeof m.text !== 'string') m.text = '';

		if (!global.db.data.settings[this.user.jid]?.public && !m.fromMe) return;
		if (m.isBaileys) return;
		m.exp += Math.ceil(Math.random() * 10);

		let usedPrefix;
		let _user = global.db.data && global.db.data.users && global.db.data.users[JID_USER];

		const groupMetadata = m.isGroup ? await this.groupMetadata(m.chat).catch(() => ({})) : {}
		const participants = m.isGroup ? (groupMetadata.participants || []) : []
		        
		const botJid = cleanJid(this.user?.id)

		const groupUser = m.isGroup
		  ? findParticipant(participants, m.sender || m.key?.participant)
		  : {}

		const bot = m.isGroup
		  ? findParticipant(participants, botJid)
		  : {}

		const isRAdmin = groupUser?.admin === 'superadmin'
		const isAdmin = isRAdmin || groupUser?.admin === 'admin'
		const isBotAdmin = ['admin', 'superadmin'].includes(bot?.admin)
				
		// ==================
		// 🚫 ADMIN ONLY
		// ==================
		let chat = global.db.data.chats[m.chat]
		const isCmd = prefix.test(m.text || '')

		if (m.isGroup && chat.adminOnly && !isAdmin && !isOwner && isCmd) {
		  return m.reply('🚫 Fitur hanya untuk admin grup!')
		}

		const ___dirname = path.join(path.dirname(fileURLToPath(import.meta.url)), './plugins');
		for (let name in global.plugins) {
			if (global.opts?.gconly && !isGroup) continue
			if (global.opts?.pconly && isGroup) continue
			let plugin = global.plugins[name];
			if (!plugin) continue;
			if (plugin.disabled) continue;
			const __filename = path.join(___dirname, name);
			if (typeof plugin.all === 'function') {
				try {
					await plugin.all.call(this, m, {
						chatUpdate,
						__dirname: ___dirname,
						__filename,
					});
				} catch (e) {
					console.error(e);
					for (let [jid] of global.owner.filter(([number, _, isDeveloper]) => isDeveloper && number)) {
						let data = (await this.onWhatsApp(jid))[0] || {};
						if (data.exists) m.reply(`*Plugin:* ${name}\n*Sender:* ${JID_USER}\n*Chat:* ${m.chat}\n*Command:* ${m.text}\n\n\`\`\`${format(e)}\`\`\``.trim(), data.jid);
					}
				}
			}
			if (plugin.tags && plugin.tags.includes('admin')) {
				continue;
			}
			const str2Regex = (str) => str.replace(/[|\\{}()[\]^$+*?.]/g, '\\$&');
			let _prefix = plugin.customPrefix ? plugin.customPrefix : this.prefix ? this.prefix : global.prefix;
			let match = (
				_prefix instanceof RegExp 
					? [[_prefix.exec(m.text), _prefix]]
					: Array.isArray(_prefix) 
						? _prefix.map((p) => {
								let re = p instanceof RegExp ? p : new RegExp(str2Regex(p));
								return [re.exec(m.text), re];
							})
						: typeof _prefix === 'string' 
							? [[new RegExp(str2Regex(_prefix)).exec(m.text), new RegExp(str2Regex(_prefix))]]
							: [[[], new RegExp()]]
			).find((p) => p[1]);
			if (typeof plugin.before === 'function') {
				if (
					await plugin.before.call(this, m, {
						match,
						conn: this,
						participants,
						groupMetadata,
						user: groupUser ,
						bot,
						isROwner,
						isOwner,
						isRAdmin,
						isAdmin,
						isBotAdmin,
						isPrems,
						chatUpdate,
						__dirname: ___dirname,
						__filename,
					})
				)
					continue;
			}
			if (typeof plugin !== 'function') continue;
			if ((usedPrefix = (match[0] || '')[0])) {
				let noPrefix = m.text.replace(usedPrefix, '');
				let [command, ...args] = noPrefix.trim().split` `.filter((v) => v);
				args = args || [];
				let _args = noPrefix.trim().split` `.slice(1);
				let text = _args.join` `;
				command = (command || '').toLowerCase();
				let fail = plugin.fail || global.dfail; 
				let isAccept =
					plugin.command instanceof RegExp 
						? plugin.command.test(command)
						: Array.isArray(plugin.command) 
							? plugin.command.some((cmd) => cmd instanceof RegExp ? cmd.test(command) : cmd === command)
							: typeof plugin.command === 'string' 
								? plugin.command === command
								: false;

				if (!isAccept) continue;
				m.plugin = name;
				if (m.chat in global.db.data.chats || JID_USER in global.db.data.users) {
					let chat = global.db.data.chats[m.chat];
					let user = global.db.data.users[JID_USER];
					if (name != 'owner-unbanchat.js' && name != 'owner-exec.js' && name != 'owner-exec2.js' && name != 'tools-delete.js' && chat?.isBanned) return; 
					if (name != 'owner-unbanuser.js' && user?.banned) return;
				}
				if (plugin.rowner && plugin.owner && !(isROwner || isOwner)) {
					fail('owner', m, this);
					continue;
				}
				if (plugin.rowner && !isROwner) {
					fail('rowner', m, this);
					continue;
				}
				if (plugin.owner && !isOwner) {
					fail('owner', m, this);
					continue;
				}
				if (plugin.mods && !isMods) {
					fail('mods', m, this);
					continue;
				}
				if (plugin.premium && !isPrems) {
					fail('premium', m, this);
					continue;
				}
				if (plugin.group && !m.isGroup) {
					fail('group', m, this);
					continue;
				} else if (plugin.botAdmin && !isBotAdmin) {
					fail('botAdmin', m, this);
					continue;
				} else if (plugin.admin && !isAdmin) {
					fail('admin', m, this);
					continue;
				}
				if (plugin.private && m.isGroup) {
					fail('private', m, this);
					continue;
				}
				if (plugin.register == true && _user.registered == false) {
					fail('unreg', m, this);
					continue;
				}
				m.isCommand = true;
				let xp = 'exp' in plugin ? parseInt(plugin.exp) : 17; 
				if (xp > 200)
					m.reply('Ngecit -_-'); 
				else m.exp += xp;
				if (!isPrems && plugin.limit && global.db.data.users[JID_USER].limit < plugin.limit * 1) {
					this.reply(m.chat, `[❗] Limit anda habis, silahkan beli melalui *${usedPrefix}buy limit*`, m);
					continue; 
				}
				if (plugin.level > _user.level) {
					this.reply(m.chat, `[💬] Diperlukan level ${plugin.level} untuk menggunakan perintah ini\n*Level mu:* ${_user.level} 📊`, m);
					continue; 
				}
				let extra = {
					match,
					usedPrefix,
					noPrefix,
					_args,
					args,
					command,
					text,
					conn: this,
					participants,
					groupMetadata,
					user: groupUser ,
					bot,
					isROwner,
					isOwner,
					isRAdmin,
					isAdmin,
					isBotAdmin,
					isPrems,
					chatUpdate,
					__dirname: ___dirname,
					__filename,
				};
				try {
					await plugin.call(this, m, extra);
					if (!isPrems) m.limit = m.limit || plugin.limit || false;
				} catch (e) {
					m.error = e;
					console.error(e);
					if (e) {
						let text = format(e);
						if (e.name)
							for (let [jid] of global.owner.filter(([number, _, isDeveloper]) => isDeveloper && number)) {
								let data = (await this.onWhatsApp(jid))[0] || {};
								if (data.exists)
									m.reply(
										`*🗂️ Plugin:* ${m.plugin}\n*👤 Sender:* ${JID_USER}\n*💬 Chat:* ${m.chat}\n*💻 Command:* ${usedPrefix}${command} ${args.join(' ')}\n📄 *Error Logs:*\n\n\`\`\`${text}\`\`\``.trim(),
										data.jid
									);
							}
						m.reply(text);
					}
				} finally {
					if (typeof plugin.after === 'function') {
						try {
							await plugin.after.call(this, m, extra);
						} catch (e) {
							console.error(e);
						}
					}
					if (m.limit) m.reply(+m.limit + ' Limit terpakai ✔️');
				}
				break;
			}
		}
	} catch (e) {
		console.error(e);
	} finally {
		let user, stats = global.db.data.stats;
		if (m) {
			let JID_USER = m.sender
			if (m.sender && (m.sender.endsWith('@lid') || m.sender.startsWith('1735'))) {
				const resolved = await this.findUserId(m.sender).catch(() => null)
				if (resolved && resolved.phoneNumber) {
					JID_USER = resolved.phoneNumber.split('@')[0] + '@s.whatsapp.net'
				}
			}
			if (JID_USER && (user = global.db.data.users[JID_USER])) {
				user.exp += m.exp;
				user.limit -= m.limit * 1;
			}

			let stat;
			if (m.plugin) {
				let now = Date.now();
				if (m.plugin in stats) {
					stat = stats[m.plugin];
					if (!isNumber(stat.total)) stat.total = 1;
					if (!isNumber(stat.success)) stat.success = m.error != null ? 0 : 1;
					if (!isNumber(stat.last)) stat.last = now;
					if (!isNumber(stat.lastSuccess)) stat.lastSuccess = m.error != null ? 0 : now;
				} else
					stat = stats[m.plugin] = {
						total: 1,
						success: m.error != null ? 0 : 1,
						last: now,
						lastSuccess: m.error != null ? 0 : now,
					};
				stat.total += 1;
				stat.last = now;
				if (m.error == null) {
					stat.success += 1;
					stat.lastSuccess = now;
				}
			}
		}

		try {
			await (await import(`./lib/print.js`)).default(m, this);
		} catch (e) {
			console.log(m, m.quoted, e);
		}
		if (global.db.data.settings[this.user.jid]?.autoread) await this.readMessages([m.key]);
	}
}

const fixJid = async (conn, jid) => {
  jid = cleanJid(jid)
  try {
    const data = await conn.findUserId(jid)
    return cleanJid(data?.phoneNumber || data?.jid || jid)
  } catch {
    return jid
  }
}

const sendForceMention = async (conn, jid, text, mentions = [], quoted = null) => {
  const msg = generateWAMessageFromContent(
    jid,
    {
      extendedTextMessage: proto.Message.ExtendedTextMessage.fromObject({
        text,
        contextInfo: { mentionedJid: mentions }
      })
    },
    quoted ? { quoted } : {}
  )
  return conn.relayMessage(jid, msg.message, { messageId: msg.key.id })
}

export async function participantsUpdate({ id, participants, action, simulate = false }) {
  if (this.isInit && !simulate) return
  if (global.db.data == null) await global.loadDatabase()

  let chat = global.db.data.chats[id] || {}
  const groupMetadata = (this.chats[id] || {}).metadata || await this.groupMetadata(id).catch(() => ({}))

  switch (action) {
    case 'add':
    case 'remove':
      if (!chat.welcome) break
      for (let user of participants) {
        user = await fixJid(this, user?.phoneNumber || user?.id || user)
        let text = (
          action === 'add'
            ? chat.sWelcome || this.welcome || 'Welcome, @user!'
            : chat.sBye || this.bye || 'Bye, @user!'
        )
        .replace(/@user/g, '@' + user.split('@')[0])
        .replace(/@subject/g, groupMetadata.subject || this.getName(id))
        .replace(/@desc/g, groupMetadata.desc || '')

        await sendForceMention(this, id, text, [user])
      }
      break

    case 'promote':
    case 'demote':
      if (!chat.detect) break
      for (let user of participants) {
        user = await fixJid(this, user?.phoneNumber || user?.id || user)
        let text = (
          action === 'promote'
            ? chat.sPromote || '@user sekarang admin'
            : chat.sDemote || '@user bukan admin lagi'
        )
        .replace(/@user/g, '@' + user.split('@')[0])

        await sendForceMention(this, id, text, [user])
      }
      break
  }
}

export async function groupsUpdate(groupsUpdate) {
	for (const groupUpdate of groupsUpdate) {
		const id = groupUpdate.id;
		if (!id) continue;
		let chats = global.db.data.chats[id], text = '';
		if (!chats?.detect) continue;
		if (groupUpdate.desc) text = (chats.sDesc || this.sDesc || '```Description has been changed to```\n@desc').replace('@desc', groupUpdate.desc);
		if (groupUpdate.subject) text = (chats.sSubject || this.sSubject || '```Subject has been changed to```\n@subject').replace('@subject', groupUpdate.subject);
		if (groupUpdate.icon) text = (chats.sIcon || this.sIcon || '```Icon has been changed to```').replace('@icon', groupUpdate.icon);
		if (groupUpdate.revoke) text = (chats.sRevoke || this.sRevoke || '```Group link has been changed to```\n@revoke').replace('@revoke', groupUpdate.revoke);
		if (!text) continue;
		await this.sendMessage(id, { text, mentions: this.parseMention(text) });
	}
}

export async function deleteUpdate(message) {
	try {
		const { fromMe, id, participant } = message;
		if (fromMe) return;
		let msg = this.serializeM(this.loadMessage(id));
		if (!msg) return;
		let chat = global.db.data.chats[msg.chat];
		if (!chat.delete) return;
		await this.reply(
			msg.chat,
			`Terdeteksi @${cleanJid(participant).split('@')[0]} telah menghapus pesan\nUntuk mematikan fitur ini, ketik\n*.enable delete*`.trim(),
			msg,
			{ mentions: [cleanJid(participant)] }
		);
		this.copyNForward(msg.chat, msg).catch((e) => console.log(e, msg));
	} catch (e) {
		console.error(e);
	}
}

global.dfail = (type, m, conn) => {
  let msg = {
    rowner: (m, conn) => conn.reply(m.chat, `Ara~ command ini hanya untuk developer bot`, m),
    owner: (m, conn) => conn.reply(m.chat, `Nee~ command ini khusus owner`, m),
    mods: (m, conn) => conn.reply(m.chat, `Hehe~ hanya moderator yang boleh pakai fitur ini`, m),
    premium: (m, conn) => conn.reply(m.chat, `Ups~ fitur ini khusus pengguna premium`, m),
    group: (m, conn) => conn.reply(m.chat, `Ara~ command ini cuma bisa dipakai di grup`, m),
    private: (m, conn) => conn.reply(m.chat, `Nee~ command ini hanya bisa dipakai di chat pribadi`, m),
    admin: (m, conn) => conn.reply(m.chat, `Hehe~ hanya admin grup yang boleh pakai fitur ini`, m),
    botAdmin: (m, conn) => conn.reply(m.chat, `Ara~ jadikan aku admin dulu`, m),
    unreg: (m, conn) => conn.reply(m.chat, `Ara~ kamu belum terdaftar.\nDaftar dulu ya kalau mau pakai fiturku~\n.daftar Nama.Umur`, m),
  }[type]

  if (!msg) return
  return msg(m, conn)
}

let file = global.__filename(import.meta.url, true);
watchFile(file, async () => {
	unwatchFile(file);
	console.log(chalk.redBright("Update 'handler.js'"));
	if (global.reloadHandler) console.log(await global.reloadHandler());
});