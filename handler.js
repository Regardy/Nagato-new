import { smsg } from './lib/simple.js';
import { buttonReplyId } from './lib/button-compat.js';
import { getUser, getEntitlement, authorizeAndUseLimit, refundLimit, withDatabaseActivity } from './lib/user-service.js';
import { initializeChatAndSettings } from './lib/database.js';
import { generateWAMessageFromContent, proto } from 'baileys'
import { format } from 'util';
import { fileURLToPath } from 'url';
import path from 'path';
import { unwatchFile, watchFile } from 'fs';
import chalk from 'chalk';

const isNumber = (x) => typeof x === 'number' && !isNaN(x);
const cleanJid = jid => {
  if (!jid) return ''
  if (typeof jid !== 'string') jid = String(jid)

  // Device normalization is safe; PN and LID are different namespaces.
  return jid.replace(/:\d+@/g, '@')
}

const sameUser = (a, b) => {
  a = cleanJid(a)
  b = cleanJid(b)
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


export function allowPrivateChatMessage(m, conn, userData = {}) {
  if (m.isCommand) return true
  const audioSticker = global.plugins?.['sticker-audiosticker.js']
  if (audioSticker && !audioSticker.disabled && typeof audioSticker.acceptsSessionInput === 'function' &&
    audioSticker.acceptsSessionInput.call(conn, m, { conn, userData }) === true) return true
  const body = typeof m.text === 'string' ? m.text.trim() : ''
  return /^[.!#/$]/.test(body) && Boolean(body.slice(1).trim())
}

export async function handler(chatUpdate) {
	if (!chatUpdate?.messages?.length) return;
	return withDatabaseActivity(() => handleMessage.call(this, chatUpdate));
}

async function handleMessage(chatUpdate) {
	if (!chatUpdate) return;
	this.pushMessage(chatUpdate.messages).catch(console.error);
	let m = chatUpdate.messages[chatUpdate.messages.length - 1];
	if (!m) return;
	if (global.db.data == null) await global.loadDatabase();
	let JID_USER;
	let userInitialized = false;
	try {
		const rawText = m.message?.extendedTextMessage?.text || m.message?.conversation || ''
		const traceAudioSticker = /^[.!#/$](sa|audiosticker)(?:\s|$)/i.test(rawText) && !m.key?.fromMe
		const quoteShape = message => {
		  const content = message?.extendedTextMessage || {}
		  const context = content.contextInfo || {}
		  return {
		    messageKeys: Object.keys(message || {}),
		    contextKeys: Object.keys(context),
		    quotedKeys: Object.keys(context.quotedMessage || {}),
		    hasReplyId: Boolean(context.stanzaId)
		  }
		}
		const rawQuoteShape = traceAudioSticker ? quoteShape(m.message) : null
		m = smsg(this, m) || m;
		if (traceAudioSticker) console.debug('[AUDIOSTICKER RECEIVE]', {
		  fromMe: Boolean(m.key?.fromMe), before: rawQuoteShape, after: quoteShape(m.message)
		})
		if (!m) return;
		m.exp = 0;
		m.limit = false;

		// ==================
		// ❌ ANTI BUG
		// ==================
		if (m.chat === 'status@broadcast') return
		if (!m.message) return
		if (m.key.fromMe) return
		if (m.isBaileys) return


		// Normalize legacy, list, and native-flow button responses before plugin dispatch.
		try {
			const buttonId = buttonReplyId(m.message)
			if (buttonId) {
				m.text = buttonId
				m.isCommand = true
			}
		} catch (err) {
			console.error('Gagal membaca respons tombol:', err)
		}
		// ==================
		// 📊 RE-MAPPING SENDER (ANTIDOTE FOR LID & NaN BUG)
		// ==================
		const sourceJid = this.decodeJid(m.sender)
		JID_USER = sourceJid
		if (!/^\d+@(s\.whatsapp\.net|lid)$/.test(JID_USER || '')) return
		if (JID_USER.endsWith('@lid')) {
			const resolved = await this.findUserId(JID_USER).catch(() => null)
			const phoneNumber = this.decodeJid(resolved?.phoneNumber)
			if (/^\d+@s\.whatsapp\.net$/.test(phoneNumber || '')) JID_USER = phoneNumber
		}
		// Keep transport/display identity stable for existing plugins. The
		// canonical database identity is explicit and shared with settlement.
		m.userJid = JID_USER;
        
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
		let userData = await getUser(JID_USER)
		userInitialized = true;
		global.db.data.chats[m.chat] ||= {}

		// ==================
		// 🧠 BASIC INFO
		// ==================
		const isGroup = m.key?.remoteJid?.endsWith('@g.us')

		// ==================
		// 💎 PREMIUM
		// ==================
		let isPrems = isROwner || Boolean(await getEntitlement(JID_USER))

		// ==================
		// 🚫 SKIP STATUS / STORY
		// ==================
		const isStatus = m.key?.remoteJid === 'status@broadcast' || m.key?.participant === 'status@broadcast'
		if (isStatus) return

		// =======================================================
		// 🔓 PRIVATE CHAT UNLOCKED (SINKRONISASI COUPLING TOMBOL)
		// =======================================================
		if (!isGroup && !allowPrivateChatMessage(m, this, userData)) return

		// ==================
		// 🚫 GC / PC ONLY OPTIONS
		// ==================
		if (global.opts?.gconly && !isGroup) return
		if (global.opts?.pconly && isGroup) return

		// ==================
		// ⚙️ EXP LIMIT
		// ==================
		if (m.sender.endsWith('@broadcast') || m.sender.endsWith('@newsletter')) return;
		
		// ==================
		// 🗃️ DATABASE CONNECT
		// ==================
		this.conn = this;
		m.conn = this;
		initializeChatAndSettings(m, this);

		if (typeof m.text !== 'string') m.text = '';

		if (!global.db.data.settings[this.user.jid]?.public && !m.fromMe) return;
		if (m.isBaileys) return;
		m.exp += Math.ceil(Math.random() * 10);

		let usedPrefix;
		let _user = userData;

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
		const prefix = this.prefix || global.prefix
		const prefixes = Array.isArray(prefix) ? prefix : [prefix]
		const isCmd = Boolean(m.isCommand) || prefixes.some(value => {
		  if (value instanceof RegExp) return new RegExp(value.source, value.flags).test(m.text || '')
		  return typeof value === 'string' && Boolean(value) && (m.text || '').startsWith(value)
		})

		if (m.isGroup && chat.adminOnly && !isAdmin && !isOwner && isCmd) {
		  return m.reply('🚫 Fitur hanya untuk admin grup!')
		}

		const ___dirname = path.join(path.dirname(fileURLToPath(import.meta.url)), './plugins');
		// Recovery must not depend on plugin insertion/hot-reload ordering.
		// Keep the normal all/before pipeline, executing this plugin only once.
		const pluginNames = Object.keys(global.plugins);
		const recoveryIndex = pluginNames.indexOf('_antierror.js');
		if (recoveryIndex > 0) pluginNames.unshift(...pluginNames.splice(recoveryIndex, 1));
		for (let name of pluginNames) {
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
						userData,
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
					let user = userData = _user = await getUser(JID_USER);
					if (name != 'owner-unbanchat.js' && name != 'owner-exec.js' && name != 'owner-exec2.js' && name != 'tools-delete.js' && chat?.isBanned) return; 
					if (name != 'owner-unbanuser.js' && user?.banned) return;
				}
				isPrems = isROwner || Boolean(await getEntitlement(JID_USER));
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
				const userLevel = (typeof _user.level === 'number' || typeof _user.level === 'string') &&
					Number.isFinite(Number(_user.level)) ? Number(_user.level) : 0;
				if (plugin.level > userLevel) {
					this.reply(m.chat, `[💬] Diperlukan level ${plugin.level} untuk menggunakan perintah ini\n*Level mu:* ${userLevel} 📊`, m);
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
					userData,
					userJid: JID_USER,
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
				let limitUsed = 0;
				let pluginStarted = false;
				try {
					const cost = plugin.limit === true ? 1 : plugin.limit == null || plugin.limit === false ? 0 : plugin.limit;
					if (!Number.isSafeInteger(cost) || cost < 0) throw new Error(`Invalid limit metadata: ${name}`);
					if (cost > 0 || plugin.premium) {
						// Permission and debit share one transaction-time entitlement.
						const charge = await authorizeAndUseLimit(JID_USER, cost, { requirePremium: Boolean(plugin.premium) });
						if (!charge.ok) {
							if (charge.reason === 'PREMIUM_REQUIRED') await fail('premium', m, this);
							else await this.reply(m.chat, `[❗] Limit anda habis, silahkan beli melalui *${usedPrefix}buy limit*`, m);
							continue;
						}
						limitUsed = charge.used;
						userData.limit = charge.remaining;
						extra.isPrems = isPrems = Boolean(charge.unlimited);
					}
					m.limit = limitUsed;
					pluginStarted = true;
					await plugin.call(this, m, extra);
				} catch (e) {
					// Preserve the old throw-is-unbilled contract. The message lease
					// keeps this refund in the same reset epoch as its admission.
					if (limitUsed > 0) {
						try {
							const remaining = await refundLimit(JID_USER, limitUsed);
							if (remaining !== null) userData.limit = remaining;
							limitUsed = 0;
						} catch (refundError) {
							console.error('[LIMIT REFUND] Gagal:', refundError);
						}
					}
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
					if (pluginStarted && typeof plugin.after === 'function') {
						try {
							await plugin.after.call(this, m, extra);
						} catch (e) {
							console.error(e);
						}
					}
					m.limit = limitUsed;
					if (limitUsed) m.reply(limitUsed + ' Limit terpakai ✔️');
				}
				break;
			}
		}
	} catch (e) {
		console.error(e);
	} finally {
		let user, stats = global.db.data.stats;
		if (m) {
			if (userInitialized && (user = global.db.data.users[JID_USER]) &&
				Number.isSafeInteger(user.exp) && user.exp >= 0 &&
				Number.isSafeInteger(m.exp) && m.exp >= 0) {
				// Do not re-poison EXP after recovery with an overflowing reward.
				user.exp += Math.min(m.exp, Number.MAX_SAFE_INTEGER - user.exp);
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
		if (m && global.db.data.settings[this.user.jid]?.autoread) await this.readMessages([m.key]);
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
        user = cleanJid(user?.id || user?.jid || user?.lid || user?.phoneNumber || user)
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
        user = cleanJid(user?.id || user?.jid || user?.lid || user?.phoneNumber || user)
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