import assert from 'node:assert/strict'
import test from 'node:test'
import { createUserService } from '../lib/user-service.js'
import { resolveUserJid } from '../lib/user-jid.js'
import userService from '../lib/user-service.js'
import antierror from '../plugins/_antierror.js'
import premium from '../plugins/_premium.js'
import * as antitoxic from '../plugins/_antitoxic.js'
import addLimit from '../plugins/owner-addlimit.js'
import addPrem from '../plugins/owner-addprem.js'
import deleteUserCommand from '../plugins/owner-deluser.js'
import banUser from '../plugins/owner-banuser.js'
import unbanUser from '../plugins/owner-unbanuser.js'
import cheat from '../plugins/owner-cheat.js'
import resetLimit from '../plugins/resetlimit.js'
import setRedeem from '../plugins/set-redeem.js'

const tick = () => new Promise(resolve => setImmediate(resolve))

function fixture({ users = {}, write } = {}) {
  const db = {
    data: { users: structuredClone(users) },
    writes: 0,
    async write() {
      if (write) await write(db)
      db.writes++
    },
  }
  const service = createUserService({ getDatabase: async () => db, getOwnerJids: () => [] })
  return { db, service }
}

function installGlobalDb(users = {}, chats = {}) {
  const db = {
    data: { users: structuredClone(users), chats: structuredClone(chats), redeem: null },
    writes: 0,
    async write() { this.writes++ },
  }
  globalThis.db = db
  globalThis.owner = []
  return db
}

function connection(overrides = {}) {
  return {
    decodeJid: jid => String(jid).replace(/:\\d+@/g, '@'),
    findUserId: async () => null,
    groupMetadata: async () => ({ participants: [] }),
    reply: async () => {},
    sendMessage: async () => ({ key: { id: 'offline' } }),
    groupParticipantsUpdate: async () => {},
    ...overrides,
  }
}

function message(overrides = {}) {
  return { sender: '7001@lid', userJid: '6281234567890@s.whatsapp.net', chat: '6281234567890-1@g.us',
    isGroup: true, text: '', mentionedJid: [], reply: async () => {}, ...overrides }
}

test('resolveUserJid maps only verified LID phone numbers and keeps unresolved LIDs distinct', async () => {
  const conn = {
    decodeJid: jid => String(jid).replace(/:\\d+@/g, '@'),
    findUserId: async jid => jid === '9001@lid' ? { phoneNumber: '6281234567890:4@s.whatsapp.net' } : null,
  }
  assert.equal(await resolveUserJid('6281234567890', conn), '6281234567890@s.whatsapp.net')
  assert.equal(await resolveUserJid('9001:3@lid', conn), '6281234567890@s.whatsapp.net')
  assert.equal(await resolveUserJid('9002@lid', conn), '9002@lid')
  assert.equal(await resolveUserJid('not-a-jid', conn), null)
})

test('deleteUser serializes before a queued refund and prevents account recreation', async () => {
  let enterWrite
  let releaseWrite
  const entered = new Promise(resolve => { enterWrite = resolve })
  const blocked = new Promise(resolve => { releaseWrite = resolve })
  let block = false
  const jid = '6281234567890@s.whatsapp.net'
  const { db, service } = fixture({
    users: { [jid]: { limit: 8 } },
    write: async () => { if (block) { enterWrite(); await blocked } },
  })
  block = true

  const deleting = service.deleteUser(jid)
  await entered
  const refunding = service.refundLimit(jid, 3)
  releaseWrite()

  assert.equal(await deleting, true)
  assert.equal(await refunding, null)
  assert.equal(Object.hasOwn(db.data.users, jid), false)
  assert.equal(db.writes, 1)
})

test('manual reset waits for active message leases, resets valid users, and leaves the daily marker alone', async () => {
  const jid = '6281234567890@s.whatsapp.net'
  const lid = '9001@lid'
  const { db, service } = fixture({ users: {
    [jid]: { limit: 2, extension: { keep: true } },
    [lid]: { limit: 4 },
    invalid: { limit: 9 },
  } })
  let completion
  let scheduled

  await service.withDatabaseActivity(async () => {
    const request = await service.resetAllLimits(25)
    scheduled = request.scheduled
    completion = request.completion
    assert.equal(db.data.users[jid].limit, 2, 'manual reset must not run inside its own message lease')
  })

  assert.equal(scheduled, true)
  const result = await completion
  assert.equal(result.reset, true)
  assert.equal(result.total, 2)
  assert.equal(db.data.users[jid].limit, 25)
  assert.equal(db.data.users[lid].limit, 25)
  assert.deepEqual(db.data.users[jid].extension, { keep: true })
  assert.equal(db.data.lastReset, undefined, 'manual reset must not forge the daily scheduler marker')
  assert.equal(db.data.users.invalid.limit, 9)
})

test('manual reset rejects values outside positive safe-integer policy without changing records', async () => {
  const jid = '6281234567890@s.whatsapp.net'
  const { db, service } = fixture({ users: { [jid]: { limit: 2 } } })
  for (const limit of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, '25']) {
    await assert.rejects(service.resetAllLimits(limit), error => error.code === 'INVALID_AMOUNT')
  }
  assert.equal(db.data.users[jid].limit, 2)
  assert.equal(db.writes, 0)
})

test('manual reset holds the exclusive barrier through persistence and delays new activities', async () => {
  const jid = '6281234567890@s.whatsapp.net'
  let enterWrite
  let releaseWrite
  const entered = new Promise(resolve => { enterWrite = resolve })
  const blocked = new Promise(resolve => { releaseWrite = resolve })
  let hold = false
  const { db, service } = fixture({ users: { [jid]: { limit: 4 } }, write: async () => {
    if (hold) { enterWrite(); await blocked }
  } })
  hold = true
  const resetting = service.resetAllLimits(30)
  await entered
  let activityEntered = false
  const nextActivity = service.withDatabaseActivity(async () => { activityEntered = true })
  await tick()
  assert.equal(activityEntered, false)
  releaseWrite()
  const result = await resetting
  await nextActivity
  assert.equal(result.scheduled, false)
  assert.equal(result.result.limit, 30)
  assert.equal(activityEntered, true)
  assert.equal(db.data.users[jid].limit, 30)
})

test('_antierror mutates only m.userJid and clamps balance fields to safe integers', async () => {
  const pn = '6281234567890@s.whatsapp.net'
  const lid = '7001@lid'
  const db = installGlobalDb({
    [pn]: { money: Number.MAX_SAFE_INTEGER + 10, health: 200000, exp: Number.MAX_SAFE_INTEGER + 10,
      limit: Number.MAX_SAFE_INTEGER + 10, bank: Number.MAX_SAFE_INTEGER + 10 },
    [lid]: { money: 7, health: 50, exp: 3, limit: 4, bank: 5 },
  })
  const m = message({ sender: lid, userJid: pn })

  await antierror.all(m)

  for (const field of ['money', 'exp', 'limit', 'bank']) assert.equal(db.data.users[pn][field], Number.MAX_SAFE_INTEGER)
  assert.equal(db.data.users[pn].health, 100000)
  assert.equal(db.data.users[lid].limit, 4)
  assert.equal(db.writes, 1)
})

test('_antierror EXP repair rolls back on failed persistence and can retry', async () => {
  const jid = '6281234567890@s.whatsapp.net'
  const db = installGlobalDb({ [jid]: {
    exp: '12.75', money: 7, bank: 3, limit: 5, extension: { keep: true },
  } })
  const before = structuredClone(db.data.users[jid])
  const originalWrite = db.write
  db.write = async () => { throw new Error('EXP persist failure') }
  await assert.rejects(antierror.all(message({ userJid: jid })), /EXP persist failure/)
  assert.deepEqual(db.data.users[jid], before)
  db.write = originalWrite
  await antierror.all(message({ userJid: jid }))
  assert.equal(db.data.users[jid].exp, 12)
  assert.equal(db.data.users[jid].limit, 5)
  assert.equal(db.data.users[jid].extension.keep, true)
  assert.equal(db.writes, 1)
})

test('_antierror EXP repair never recreates a missing account or ignores corrupt quota', async () => {
  const jid = '6281234567890@s.whatsapp.net'
  const db = installGlobalDb()
  await antierror.all(message({ userJid: jid }))
  assert.equal(Object.hasOwn(db.data.users, jid), false)
  assert.equal(db.writes, 0)
  db.data.users[jid] = { exp: null, limit: NaN, money: 7, bank: 3 }
  await assert.rejects(antierror.all(message({ userJid: jid })), error => error.code === 'INVALID_BALANCE')
  assert.equal(db.data.users[jid].exp, null)
  assert.ok(Number.isNaN(db.data.users[jid].limit))
  assert.equal(db.writes, 0)
})

test('_premium expires the account atomically at the expiry boundary but keeps Infinity permanent', async () => {
  const pn = '6281234567890@s.whatsapp.net'
  const expiredAt = 1700
  const originalNow = Date.now
  const db = installGlobalDb({
    [pn]: { role: 'Premium user', premiumTime: expiredAt, premium: true },
    '6281234567891@s.whatsapp.net': { role: 'Premium user', premiumTime: Infinity, premium: true },
    '6281234567892@s.whatsapp.net': { role: 'Premium user', premiumTime: null, premium: true },
  })
  Date.now = () => expiredAt
  try {
    await premium.before(message({ userJid: pn }))
    await premium.before(message({ userJid: '6281234567891@s.whatsapp.net' }))
    await premium.before(message({ userJid: '6281234567892@s.whatsapp.net' }))
  } finally {
    Date.now = originalNow
  }
  assert.deepEqual({ role: db.data.users[pn].role, premiumTime: db.data.users[pn].premiumTime, premium: db.data.users[pn].premium },
    { role: 'Free user', premiumTime: 0, premium: false })
  assert.deepEqual({ role: db.data.users['6281234567891@s.whatsapp.net'].role,
    premiumTime: db.data.users['6281234567891@s.whatsapp.net'].premiumTime,
    premium: db.data.users['6281234567891@s.whatsapp.net'].premium },
  { role: 'Premium user', premiumTime: Infinity, premium: true })
  assert.deepEqual({ role: db.data.users['6281234567892@s.whatsapp.net'].role,
    premiumTime: db.data.users['6281234567892@s.whatsapp.net'].premiumTime,
    premium: db.data.users['6281234567892@s.whatsapp.net'].premium },
  { role: 'Premium user', premiumTime: null, premium: true })
  assert.equal(db.writes, 3)
})

test('_antitoxic records warnings against the resolved database JID, not the transport LID', async () => {
  const pn = '6281234567890@s.whatsapp.net'
  const lid = '7001@lid'
  const db = installGlobalDb({
    [pn]: { warning: 4, banned: true, limit: 10 },
    [lid]: { warning: 1, banned: true, limit: 80 },
  }, { '6281234567890-1@g.us': { antiBadword: true } })
  const replies = []
  let removed
  const conn = connection({ groupParticipantsUpdate: async (...args) => { removed = args } })
  const m = message({ sender: lid, userJid: pn, text: 'anjing', reply: async value => replies.push(value) })
  await antitoxic.before.call(conn, m, { isBotAdmin: true })
  assert.equal(db.data.users[pn].warning, 0)
  assert.equal(db.data.users[pn].banned, false)
  assert.equal(db.data.users[lid].warning, 1)
  assert.equal(db.writes, 1)
  assert.deepEqual(removed, [m.chat, [lid], 'remove'])
  assert.ok(replies.some(value => String(value).includes('warning')))
})

test('owner-addlimit accepts both explicit PN and verified LID targets', async () => {
  const pn = '6281234567890@s.whatsapp.net'
  const targetPn = '6281234567891@s.whatsapp.net'
  const lid = '9001@lid'
  const db = installGlobalDb({ [targetPn]: { limit: 3 }, [pn]: { limit: 10 }, [lid]: { limit: 77 } })
  const conn = connection({ findUserId: async jid => jid === lid ? { phoneNumber: targetPn } : null })
  await addLimit(message({ text: `${targetPn.split('@')[0]} 4` }), { conn, text: `${targetPn.split('@')[0]} 4` })
  await addLimit(message({ mentionedJid: [lid], text: '@9001 5' }), { conn, text: '@9001 5' })
  assert.equal(db.data.users[targetPn].limit, 12)
  assert.equal(db.data.users[lid].limit, 77)
  assert.equal(db.writes, 2)
})

test('owner-addprem grants PN and verified LID targets through atomic transactions', async () => {
  const targetPn = '6281234567891@s.whatsapp.net'
  const lid = '9001@lid'
  const db = installGlobalDb({ [targetPn]: { premium: false, premiumTime: 0 }, [lid]: { premium: false, premiumTime: 0 } })
  const conn = connection({ findUserId: async jid => jid === lid ? { phoneNumber: targetPn } : null })
  const now = Date.now()
  await addPrem(message({ mentionedJid: [lid] }), { conn, args: ['2'], command: 'addprem', usedPrefix: '.' })
  await addPrem(message(), { conn, args: ['3', targetPn.split('@')[0]], command: 'addprem', usedPrefix: '.' })
  assert.equal(db.data.users[targetPn].premium, true)
  assert.ok(db.data.users[targetPn].premiumTime >= now + 2 * 86400000)
  assert.equal(db.data.users[lid].premium, false, 'a verified LID maps to its PN record without merging old LID data')
  assert.equal(db.writes, 2)
})

test('owner-deluser deletes the verified participant record without recreating it on refund', async () => {
  const pn = '6281234567891@s.whatsapp.net'
  const lid = '9001@lid'
  const db = installGlobalDb({ [pn]: { limit: 8 }, [lid]: { limit: 77 } })
  const conn = connection({
    findUserId: async jid => jid === lid ? { phoneNumber: pn } : null,
    groupMetadata: async () => ({ participants: [{ id: lid, phoneNumber: pn }] }),
  })
  await deleteUserCommand(message({ quoted: { sender: lid } }), { conn, text: '' })
  assert.equal(Object.hasOwn(db.data.users, pn), false)
  assert.equal(db.data.users[lid].limit, 77)
  assert.equal(await userService.refundLimit(pn, 2), null)
  assert.equal(Object.hasOwn(db.data.users, pn), false)
})

test('owner-banuser and owner-unbanuser use the same verified PN/LID target', async () => {
  const pn = '6281234567891@s.whatsapp.net'
  const lid = '9001@lid'
  const db = installGlobalDb({ [pn]: { banned: false, banReason: '' }, [lid]: { banned: false } })
  const conn = connection({ findUserId: async jid => jid === lid ? { phoneNumber: pn } : null })
  await banUser(message({ text: '9001@lid flood' }), { conn, text: '9001@lid flood' })
  assert.equal(db.data.users[pn].banned, true)
  assert.equal(db.data.users[pn].banReason, 'flood')
  await unbanUser(message({ mentionedJid: [lid] }), { conn, text: '@9001' })
  assert.equal(db.data.users[pn].banned, false)
  assert.equal(db.data.users[pn].banReason, '')
  assert.equal(db.data.users[lid].banned, false)
  assert.equal(db.writes, 2)
})

test('owner-cheat mutates the canonical userJid through a safe transaction', async () => {
  const pn = '6281234567890@s.whatsapp.net'
  const lid = '7001@lid'
  const db = installGlobalDb({ [pn]: { limit: 1 }, [lid]: { limit: 88 } })
  await cheat(message({ sender: lid, userJid: pn }), { conn: connection() })
  assert.equal(db.data.users[pn].limit, 9999)
  assert.equal(db.data.users[pn].money, 99999999999)
  assert.equal(db.data.users[pn].bank, 999999999)
  assert.equal(db.data.users[lid].limit, 88)
  assert.equal(db.writes, 1)
})

test('resetlimit schedules its manual reset after the current lease and acknowledges completion', async () => {
  const pn = '6281234567890@s.whatsapp.net'
  const target = '6281234567891@s.whatsapp.net'
  const db = installGlobalDb({ [pn]: { limit: 3 }, [target]: { limit: 9 }, invalid: { limit: 50 } })
  let finishReply
  const replied = new Promise(resolve => { finishReply = resolve })
  const conn = connection({ reply: async (_chat, text) => finishReply(text) })
  await userService.withDatabaseActivity(async () => {
    await resetLimit(message({ userJid: pn }), { conn, args: [] })
    assert.equal(db.data.users[target].limit, 9, 'command must return before waiting for the exclusive reset barrier')
  })
  const reply = await replied
  assert.equal(db.data.users[pn].limit, 25)
  assert.equal(db.data.users[target].limit, 25)
  assert.equal(db.data.users.invalid.limit, 50)
  assert.match(reply, /Berhasil direset 25 \/ user/)
  assert.equal(db.data.lastReset, undefined)
})

test('set-redeem stores safe nonnegative integer rewards and rejects fractional or unsafe amounts', async () => {
  const db = installGlobalDb()
  const replies = []
  const m = message({ reply: async text => replies.push(text) })
  const conn = connection()
  const originalLog = console.log
  const originalError = console.error
  console.log = () => {}
  console.error = () => {}
  try {
    await setRedeem(m, { conn, text: 'BONUS|10|5000|50000|2', usedPrefix: '.', command: 'set-redeem' })
    assert.equal(db.data.redeem.limit, 10)
    assert.equal(db.data.redeem.exp, 5000)
    assert.equal(db.data.redeem.money, 50000)
    const saved = structuredClone(db.data.redeem)
    await setRedeem(m, { conn, text: 'BAD|1.5|2|3|2', usedPrefix: '.', command: 'set-redeem' })
    assert.deepEqual(db.data.redeem, saved)
    await setRedeem(m, { conn, text: `BAD|${Number.MAX_SAFE_INTEGER + 1}|2|3|2`, usedPrefix: '.', command: 'set-redeem' })
    assert.deepEqual(db.data.redeem, saved)
  } finally {
    console.log = originalLog
    console.error = originalError
  }
  assert.ok(replies.some(text => String(text).startsWith('❌ Error:')))
})

test('set-redeem restores the prior config when the queued database write fails', async () => {
  const previous = { code: 'OLD', limit: 1, exp: 2, money: 3, expired: 4 }
  const db = installGlobalDb()
  db.data.redeem = structuredClone(previous)
  db.write = async () => { throw new Error('offline write failure') }
  const replies = []
  const originalError = console.error
  console.error = () => {}
  try {
    await setRedeem(message({ reply: async text => replies.push(text) }), {
      conn: connection(), text: 'NEW|10|20|30|2', usedPrefix: '.', command: 'set-redeem',
    })
  } finally {
    console.error = originalError
  }
  assert.deepEqual(db.data.redeem, previous)
  assert.ok(replies.some(text => String(text).startsWith('❌ Error:')))
})
