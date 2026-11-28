// Offline only: node --experimental-vm-modules --test "test file/test-database-stage3.mjs"
// Executes actual handler/helper sources in a VM; no socket, session or disk DB.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { format } from 'node:util'
import { AsyncLocalStorage } from 'node:async_hooks'
import { createContext, SourceTextModule, SyntheticModule, runInNewContext } from 'node:vm'
import { test } from 'node:test'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const jid = '1001@s.whatsapp.net'
const botJid = '9000@s.whatsapp.net'
const chat = '1001-1@g.us'
const deferred = () => {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}
const tick = () => new Promise(resolve => setImmediate(resolve))

async function fixture({ users = {}, plugins = {}, owner = [], write, now } = {}) {
  const logs = []
  const replies = []
  const relays = []
  const writes = []
  const db = {
    data: { users: structuredClone(users), chats: {}, stats: {}, settings: {}, msgs: {}, sticker: {} },
    async write() {
      if (write) await write(db)
      writes.push(structuredClone(db.data))
    }
  }
  const conn = {
    user: { id: botJid, jid: botJid },
    prefix: '.',
    pushMessage: async () => {},
    decodeJid: value => value?.replace(/:\d+(?=@)/, ''),
    findUserId: async () => null,
    groupMetadata: async () => ({ participants: [] }),
    reply: async (_chat, text) => { replies.push(text) },
    readMessages: async () => {},
    onWhatsApp: async () => []
  }
  conn.relayMessage = async (target, message, options) => { relays.push({ target, message, options }) }
  const sandbox = {
    structuredClone, URL, RegExp,
    console: Object.fromEntries(['log', 'debug', 'error', 'warn'].map(key => [key, (...args) => logs.push(args)])),
    db, conn, owner, mods: [], opts: {}, plugins, prefix: '.',
    __filename: value => fileURLToPath(value)
  }
  sandbox.global = sandbox
  if (now) sandbox.Date = class extends Date {
    constructor(...args) { super(...(args.length ? args : [now()])) }
    static now() { return now() }
  }
  const context = createContext(sandbox)
  const modules = new Map()
  function synthetic(name, values) {
    const module = new SyntheticModule(Object.keys(values), function () {
      for (const [key, value] of Object.entries(values)) this.setExport(key, value)
    }, { context, identifier: name })
    modules.set(name, module)
    return module
  }
  synthetic('./lib/simple.js', { smsg: (_conn, message) => message })
  synthetic('./lib/button-compat.js', { buttonReplyId: () => null })
  synthetic('baileys', {
    generateWAMessageFromContent: (_jid, message) => ({ key: { id: 'offline' }, message }),
    proto: { Message: { ExtendedTextMessage: { fromObject: value => value } } }
  })
  synthetic('util', { format })
  synthetic('node:async_hooks', { AsyncLocalStorage })
  synthetic('url', { fileURLToPath })
  synthetic('path', { default: path })
  synthetic('fs', { watchFile: () => {}, unwatchFile: () => {} })
  synthetic('chalk', { default: { redBright: value => value } })
  synthetic('./lib/print.js', { default: async () => {} })
  async function load(name, parentFilename = null) {
    if (modules.has(name)) return modules.get(name)
    const request = name.split('?')[0]
    const filename = path.isAbsolute(request)
      ? request
      : path.resolve(parentFilename ? path.dirname(parentFilename) : root, request)
    const cacheKey = `file://${filename}`
    if (modules.has(cacheKey)) return modules.get(cacheKey)
    const module = new SourceTextModule(readFileSync(filename, 'utf8'), {
      context, identifier: pathToFileURL(filename).href,
      initializeImportMeta(meta) { meta.url = pathToFileURL(filename).href },
      async importModuleDynamically(specifier) {
        const dependency = await load(specifier.split('?')[0], filename)
        if (dependency.status === 'unlinked') await dependency.link(linker)
        if (dependency.status === 'linked') await dependency.evaluate()
        return dependency
      }
    })
    modules.set(cacheKey, module)
    await module.link(linker)
    return module
  }
  const linker = (specifier, referencingModule) => load(specifier, fileURLToPath(referencingModule.identifier))
  const handlerModule = await load('./handler.js')
  await handlerModule.evaluate()
  const serviceModule = await load('./lib/user-service.js')
  if (serviceModule.status === 'linked') await serviceModule.evaluate()
  function message(overrides = {}) {
    const m = {
      sender: jid, chat, isGroup: true, text: '.probe',
      key: { remoteJid: chat, participant: jid, fromMe: false },
      message: { conversation: '.probe' },
      reply: async text => { replies.push(text) },
      ...overrides
    }
    return m
  }
  const dispatch = m => handlerModule.namespace.handler.call(conn, { messages: [m] })
  async function loadPlugin(name) {
    const module = await load(`./plugins/${name}`)
    await module.evaluate()
    plugins[name] = module.namespace.default
  }
  return { db, conn, replies, writes, logs, relays, message, dispatch, loadPlugin,
    events: handlerModule.namespace, service: serviceModule.namespace }
}

function command(run = async () => {}, metadata = {}) {
  return Object.assign(run, { command: /^probe$/, ...metadata })
}

test('handler initializes full users through getUser and preserves chat/settings extensions', async () => {
  let observed
  const f = await fixture({ plugins: { 'probe.js': command(async (_m, extra) => { observed = extra.userData }) } })
  f.db.data.chats[chat] = { customChat: { keep: true } }
  f.db.data.settings[botJid] = { public: true, autoread: false, customSetting: 7 }
  await f.dispatch(f.message())
  assert.equal(f.db.data.users[jid].limit, 20, 'new user limit must come from the Stage 2 helper')
  assert.equal(f.db.data.users[jid].level, 1)
  assert.equal(f.db.data.users[jid].health, 100)
  assert.equal(observed.limit, 20)
  assert.equal(f.db.data.chats[chat].customChat.keep, true)
  assert.equal(f.db.data.chats[chat].welcome, false)
  assert.equal(f.db.data.settings[botJid].customSetting, 7)
  assert.equal(f.db.data.settings[botJid].anticall, true)
  assert.ok(f.writes.length > 0, 'helper initialization must persist')
})

test('one remaining limit admits only one overlapping command and debits before plugin work', async () => {
  const hold = deferred()
  let admitted = 0
  const observed = []
  const livePlugins = {}
  const live = await fixture({ users: { [jid]: { limit: 1, exp: 0 } }, plugins: livePlugins })
  livePlugins['probe.js'] = command(async () => {
    admitted++
    observed.push(live.db.data.users[jid].limit)
    await hold.promise
  }, { limit: true })
  const runs = [live.dispatch(live.message()), live.dispatch(live.message())]
  try {
    await tick()
    assert.equal(admitted, 1, 'check and debit must be atomic before awaiting the plugin')
    assert.deepEqual(observed, [0], 'plugin must see its cost already charged')
  } finally {
    hold.resolve()
    await Promise.all(runs)
  }
  assert.equal(live.db.data.users[jid].limit, 0, 'finally must not debit a second time')
})

test('R1: database identity resolves once without overwriting the inherited transport sender', async () => {
  const lid = '7001@lid'
  const plugins = {}
  const f = await fixture({ users: {
    [jid]: { limit: 4, exp: 9, money: 2, extension: { keep: [1, 2] } },
    [lid]: { limit: 77, exp: 50, untouched: true }
  }, plugins })
  let lookups = 0
  let observed
  f.conn.findUserId = async () => ({ phoneNumber: ++lookups === 1 ? jid : '2002@s.whatsapp.net' })
  plugins['probe.js'] = command(async (m, extra) => {
    observed = { sender: m.sender, userJid: m.userJid, contextJid: extra.userJid }
    f.db.data.users[extra.userJid].money += 1
  }, { limit: 1 })
  // Like simple.serialize(): sender is an inherited getter without a setter.
  const m = f.message({ key: { remoteJid: chat, participant: lid, fromMe: false } })
  delete m.sender
  Object.setPrototypeOf(m, { get sender() { return lid } })
  await f.dispatch(m)
  assert.deepEqual(observed, { sender: lid, userJid: jid, contextJid: jid })
  assert.equal(Object.hasOwn(m, 'sender'), false, 'do not shadow the serializer getter')
  assert.equal(lookups, 1, 'settlement must not resolve identity again')
  assert.equal(f.db.data.users[jid].limit, 3)
  assert.equal(f.db.data.users[jid].money, 3)
  assert.ok(f.db.data.users[jid].exp > 9)
  assert.equal(f.db.data.users[lid].limit, 77, 'old LID keys must not be merged/deleted')
  assert.deepEqual(f.db.data.users[jid].extension, { keep: [1, 2] })
})

test('R1: group admin authorization uses LID aliases without conflating identical PN/LID digits', async () => {
  const lid = '7001@lid'
  for (const [participants, expected] of [
    [[{ id: lid, admin: 'admin' }], true],
    [[{ id: jid, lid, admin: 'admin' }], true],
    [[{ id: '7001@s.whatsapp.net', admin: 'admin' }], false],
    [[{ id: '7001@s.whatsapp.net', admin: 'admin' }, { id: lid, admin: null }], false]
  ]) {
    let calls = 0
    const f = await fixture({ plugins: {
      'probe.js': command(async () => { calls++ }, { admin: true, limit: 1 })
    } })
    f.conn.findUserId = async () => ({ phoneNumber: jid })
    f.conn.groupMetadata = async () => ({ participants })
    const text = '.probe @7001'
    const mentions = [lid]
    const m = f.message({ sender: lid, text,
      key: { remoteJid: chat, participant: lid, fromMe: false },
      message: { imageMessage: { caption: text, contextInfo: { mentionedJid: mentions } } },
      mentionedJid: mentions })
    await f.dispatch(m)
    assert.equal(calls, Number(expected), JSON.stringify(participants))
    assert.equal(m.sender, lid)
    assert.equal(m.text, text)
    assert.equal(m.message.imageMessage.caption, text)
    assert.deepEqual(m.mentionedJid, [lid])
    assert.deepEqual(m.message.imageMessage.contextInfo.mentionedJid, [lid])
  }
})

test('R1: welcome and promote captions retain actual LID mention JIDs', async () => {
  const lid = '7001@lid'
  const f = await fixture()
  f.conn.chats = {}
  f.conn.groupMetadata = async () => ({ subject: 'Offline group', participants: [] })
  f.conn.findUserId = async () => ({ phoneNumber: jid })
  f.db.data.chats[chat] = { welcome: true, detect: true }
  for (const action of ['add', 'remove', 'promote', 'demote']) {
    await f.events.participantsUpdate.call(f.conn, { id: chat, participants: [lid], action })
    const content = f.relays.at(-1).message.extendedTextMessage
    assert.deepEqual([...content.contextInfo.mentionedJid], [lid])
    assert.ok(content.text.includes('@7001'))
    assert.ok(!content.text.includes('@1001'))
  }
})

test('R2: corrupt user levels are zero for command guards, numeric strings compare numerically', async () => {
  for (const [level, expected] of [
    [NaN, false], [null, false], [undefined, false], ['broken', false],
    [Infinity, false], [-Infinity, false], [true, false], [{}, false],
    [0, false], ['0', false], ['2', true], [2, true]
  ]) {
    let calls = 0
    const f = await fixture({ users: { [jid]: { limit: 2, level } }, plugins: {
      'probe.js': command(async () => { calls++ }, { level: 1, limit: 1 })
    } })
    await f.dispatch(f.message())
    assert.equal(calls, Number(expected), `level=${String(level)}`)
    assert.equal(f.db.data.users[jid].limit, expected ? 1 : 2)
    if (!expected) assert.ok(f.replies.some(text => /Level mu:.*0/.test(text) || /Level mu:\* 0/.test(text)))
  }
})

test('R3: same-day reset bypasses the exclusive gate while a slow message is active', async () => {
  const entered = deferred()
  const release = deferred()
  const plugins = {}
  const now = () => Date.UTC(2026, 10, 27, 5)
  const f = await fixture({ users: { [jid]: { limit: 4 } }, plugins, now })
  f.db.data.lastReset = '27/11/2026'
  let calls = 0
  plugins['probe.js'] = command(async () => {
    if (++calls === 1) { entered.resolve(); await release.promise }
  }, { limit: 1 })
  const first = f.dispatch(f.message())
  await entered.promise
  let noop
  const resetting = f.service.resetLimits().then(result => { noop = result })
  await tick()
  const second = f.dispatch(f.message())
  try {
    await tick()
    assert.equal(noop?.reset, false, 'no-op must finish before the slow handler releases its lease')
    assert.equal(calls, 2, 'no-op must not make a new message queue behind a slow handler')
  } finally {
    release.resolve()
    await Promise.all([first, resetting, second])
  }
  assert.equal(f.db.data.users[jid].limit, 2)
  assert.equal(await f.service.withDatabaseActivity(async () => (await f.service.resetLimits()).reset), false)
})

test('R6: reset skips invalid keys and non-record entries without aborting valid users', async () => {
  const second = '1002@lid'
  const premium = '1003@s.whatsapp.net'
  const invalid = { '': {}, null: null, undefined: undefined, 'bad-jid': { limit: 1 },
    '1100@s.whatsapp.net': null, '1101@s.whatsapp.net': undefined,
    '1102@s.whatsapp.net': [], '1103@lid': 5, '1104@lid': false, '1105@lid': 'broken' }
  const f = await fixture({ users: { ...invalid, [jid]: { limit: 1, extension: { keep: true } },
    [second]: { limit: 2 }, [premium]: { limit: 99, premium: true, premiumTime: null },
    [botJid]: { limit: 88 } }, now: () => Date.UTC(2026, 10, 27, 5) })
  const result = await f.service.resetLimits()
  assert.equal(result.reset, true)
  assert.equal(result.total, 2)
  assert.equal(f.db.data.users[jid].limit, 50)
  assert.equal(f.db.data.users[second].limit, 50)
  assert.equal(f.db.data.users[premium].limit, 99)
  assert.equal(f.db.data.users[botJid].limit, 88)
  assert.equal(f.db.data.lastReset, '27/11/2026')
  for (const [key, value] of Object.entries(invalid)) assert.deepEqual(f.db.data.users[key], value)
  assert.deepEqual(f.db.data.users[jid].extension, { keep: true })
  assert.equal((await f.service.resetLimits()).reset, false)
})

test('R4: failed debit or credit rolls back only its delta and preserves concurrent legacy rewards', async () => {
  for (const original of [10, '10']) {
    for (const operation of ['checkAndUseLimit', 'addLimit']) {
      const entered = deferred()
      const release = deferred()
      let fail = false
      const f = await fixture({ users: { [jid]: { limit: original, extension: 'keep' } }, write: async () => {
        if (fail) { entered.resolve(); await release.promise; throw new Error('injected write failure') }
      } })
      await f.service.getUser(jid)
      fail = true
      const rejected = assert.rejects(f.service[operation](jid, 2), /injected write failure/)
      await entered.promise
      assert.equal(f.db.data.users[jid].limit, operation === 'checkAndUseLimit' ? 8 : 12)
      f.db.data.users[jid].limit += 5 // Legacy plugin writes while db.write() is suspended.
      release.resolve()
      await rejected
      assert.equal(f.db.data.users[jid].limit, 15, `${operation}, initial=${original}: reward must survive`)
      assert.equal(f.db.data.users[jid].extension, 'keep')
      fail = false
      assert.equal((await f.service.checkAndUseLimit(jid, 2)).remaining, 13)
    }
  }
})

test('R5: a failing plugin cannot resurrect an account deleted after its debit', async () => {
  const plugins = {}
  const f = await fixture({ users: { [jid]: { limit: 2 } }, plugins })
  let calls = 0
  plugins['probe.js'] = command(async () => {
    calls++
    delete f.db.data.users[jid]
    throw new Error('failure after account deletion')
  }, { limit: 1 })
  const m = f.message()
  await f.dispatch(m)
  assert.equal(calls, 1)
  assert.equal(Object.hasOwn(f.db.data.users, jid), false)
  assert.equal(m.limit, 0)
  assert.equal(f.logs.some(args => String(args[0]).includes('[LIMIT REFUND]')), false)
  assert.equal(f.replies.some(text => /Limit terpakai/.test(text)), false)
})

test('R5: refund checks existence inside its transaction and silently skips missing/invalid records', async () => {
  const entered = deferred()
  const release = deferred()
  let blockWrite = false
  const f = await fixture({ users: { [jid]: { limit: 2 } }, write: async () => {
    if (blockWrite) { entered.resolve(); await release.promise }
  } })
  await f.service.getUser(jid)
  blockWrite = true
  const flushing = f.service.flushDatabase()
  await entered.promise
  const refunding = f.service.refundLimit(jid, 1)
  delete f.db.data.users[jid]
  release.resolve()
  await flushing
  const count = f.writes.length
  assert.equal(await refunding, null)
  assert.equal(Object.hasOwn(f.db.data.users, jid), false)
  for (const value of [null, undefined, [], 'invalid']) {
    f.db.data.users[jid] = value
    assert.equal(await f.service.refundLimit(jid, 1), null)
    assert.equal(f.db.data.users[jid], value)
  }
  assert.equal(f.writes.length, count, 'skipped refund must not write or initialize defaults')
})

test('R7: actual _antierror recovery runs once before balance validation regardless of registry order', async () => {
  for (const limit of [-5, NaN]) {
    const order = []
    const plugins = {}
    const probe = command(async () => { order.push('command') })
    Object.defineProperty(probe, 'limit', { get() { order.push('validate'); return 1 } })
    plugins['probe.js'] = probe // Deliberately inserted before the recovery plugin.
    const f = await fixture({ users: { [jid]: { limit, exp: 0 } }, plugins })
    await f.loadPlugin('_antierror.js')
    const recovery = plugins['_antierror.js'].all
    plugins['_antierror.js'].all = async function (...args) {
      order.push('recover')
      return recovery.apply(this, args)
    }
    await f.dispatch(f.message())
    assert.equal(order[0], 'recover', 'recovery must run before a corrupt balance can reject the command')
    assert.equal(order.filter(item => item === 'recover').length, 1)
    assert.ok(order.includes('validate'))
    assert.equal(order.includes('command'), false)
    if (limit < 0) {
      assert.equal(f.db.data.users[jid].limit, 0, 'legacy clamp must get a chance to repair negatives')
      assert.ok(f.replies.some(text => /Limit anda habis/.test(text)))
    } else assert.ok(Number.isNaN(f.db.data.users[jid].limit), 'unrepaired NaN still fails closed without free credit')
  }
})

test('EXP recovery repairs legacy values before transactional hooks and commands', async () => {
  for (const [exp, expected] of [
    [12.75, 12], ['12.75', 12], [' 42 ', 42], [-4.5, 0],
    [null, 0], [undefined, 0], [NaN, 0], [Infinity, 0], [-Infinity, 0],
    ['', 0], ['broken', 0], [true, 0], [{}, 0],
  ]) {
    let calls = 0
    const plugins = {}
    const f = await fixture({ users: { [jid]: {
      exp, limit: 10, money: 50, bank: 20, extension: { keep: true },
    } }, plugins })
    const probe = command(async () => {
      const user = await f.service.transactUser(jid, user => { user.exp += 5 })
      assert.equal(user.exp, expected + 5)
      calls++
    })
    plugins['probe.js'] = probe // Recovery must run first despite insertion order.
    await f.loadPlugin('_antierror.js')
    await f.dispatch(f.message())
    assert.equal(calls, 1, `legacy EXP ${String(exp)} must not block the command`)
    assert.equal(f.logs.some(args => args.some(value => value?.code === 'INVALID_BALANCE')), false)
    const user = f.db.data.users[jid]
    assert.ok(Number.isSafeInteger(user.exp) && user.exp >= expected + 5)
    assert.equal(user.limit, 10)
    assert.equal(user.money, 50)
    assert.equal(user.bank, 20)
    assert.equal(user.extension.keep, true)
  }
})

test('dispatcher EXP awards saturate at the safe integer boundary across repeated messages', async () => {
  for (const exp of [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER - 1]) {
    let calls = 0
    const plugins = {}
    const f = await fixture({ users: { [jid]: { exp, limit: 10 } }, plugins })
    plugins['probe.js'] = command(async () => {
      await f.service.transactUser(jid, user => { user.role = 'checked' })
      calls++
    })
    for (let count = 0; count < 3; count++) {
      await f.dispatch(f.message())
      assert.equal(f.db.data.users[jid].exp, Number.MAX_SAFE_INTEGER)
    }
    assert.equal(calls, 3)
    assert.equal(f.logs.some(args => args.some(value => value?.code === 'INVALID_BALANCE')), false)
  }
})

test('dispatcher ignores invalid EXP awards rather than persisting fractional or negative balances', async () => {
  for (const reward of [-100, 1.5, NaN, Infinity, '12', Number.MAX_SAFE_INTEGER + 1]) {
    const probe = command(async m => { m.exp = reward })
    const f = await fixture({ users: { [jid]: { exp: 12, limit: 10 } }, plugins: { 'probe.js': probe } })
    await f.dispatch(f.message())
    assert.equal(f.db.data.users[jid].exp, 12)
  }
})

test('R8: premium-only commands cannot use cached permission when premium expires at admission', async () => {
  for (const cost of [0, 1]) {
    let time = 1000
    let calls = 0
    const plugin = command(async () => { calls++ }, { premium: true })
    Object.defineProperty(plugin, 'limit', { get() { time = 1001; return cost } })
    const f = await fixture({ users: { [jid]: { limit: 2, premiumTime: 1001 } },
      plugins: { 'probe.js': plugin }, now: () => time })
    await f.dispatch(f.message())
    assert.equal(calls, 0, `cost=${cost}: expiry equality must revoke premium permission before admission`)
    assert.equal(f.db.data.users[jid].limit, 2, 'denied premium command must not debit ordinary quota')
    assert.ok(f.replies.some(text => /khusus pengguna premium/.test(text)))
    assert.equal(f.replies.some(text => /Limit terpakai/.test(text)), false)
  }
})

test('R8: queued atomic authorization rechecks expiry and membership at the transaction boundary', async () => {
  let time = 1000
  const entered = deferred()
  const release = deferred()
  let blockWrite = false
  const f = await fixture({ users: { [jid]: { limit: 2, premiumTime: 1001 } }, now: () => time,
    write: async () => { if (blockWrite) { entered.resolve(); await release.promise } } })
  await f.service.getUser(jid)
  assert.equal(await f.service.getEntitlement(jid), 'premium')
  blockWrite = true
  const flushing = f.service.flushDatabase()
  await entered.promise
  const admitting = f.service.authorizeAndUseLimit(jid, 1, { requirePremium: true })
  time = 1001
  release.resolve()
  await flushing
  const result = await admitting
  assert.equal(result.ok, false)
  assert.equal(result.reason, 'PREMIUM_REQUIRED')
  assert.equal(result.used, 0)
  assert.equal(f.db.data.users[jid].limit, 2)
  assert.equal((await f.service.checkAndUseLimit(jid, 1)).used, 1, 'expired users pay ordinary command costs')
})

test('reset waits for the whole active handler, including plugin after-hooks', async () => {
  const entered = deferred()
  const hold = deferred()
  const plugins = {}
  const f = await fixture({ users: { [jid]: { limit: 4, exp: 0 } }, plugins })
  const plugin = command(async () => { entered.resolve(); await hold.promise }, { limit: 1 })
  plugin.after = async () => { f.db.data.users[jid].limit += 3 }
  plugins['probe.js'] = plugin
  const running = f.dispatch(f.message())
  await entered.promise
  let resetDone = false
  const resetting = f.service.resetLimits().then(result => { resetDone = true; return result })
  try {
    await tick()
    assert.equal(resetDone, false, 'reset must wait rather than overwrite an in-flight command')
    assert.equal(f.db.data.users[jid].limit, 3)
  } finally {
    hold.resolve()
    await running
    await resetting
  }
  assert.equal(f.db.data.users[jid].limit, 50, 'reset must run after legacy command writes settle')
  assert.equal((await f.service.resetLimits()).reset, false, 'same-day reset is idempotent')
})

test('periodic main.js flush cannot persist an uncommitted reset; failed reset can retry', async () => {
  const entered = deferred()
  const hold = deferred()
  let attempts = 0
  const f = await fixture({ users: { [jid]: { limit: 7, extension: 'keep' } }, write: async () => {
    attempts++
    if (attempts === 1) {
      entered.resolve()
      await hold.promise
      throw new Error('offline write failure')
    }
  } })
  const source = readFileSync(path.join(root, 'main.js'), 'utf8')
  const fragment = source.slice(source.indexOf('if (global.db) {'), source.indexOf('let followed ='))
  let interval
  runInNewContext(fragment, {
    global: { db: f.db }, setInterval: fn => { interval = fn },
    flushDatabase: () => f.service.flushDatabase(), console: { error: () => {} }
  })
  const resetting = f.service.resetLimits().catch(error => error)
  await entered.promise
  const flushing = interval()
  try {
    await tick()
    assert.equal(attempts, 1, 'periodic flush must share the helper transaction/write queue')
  } finally {
    hold.resolve()
    await Promise.all([resetting, flushing])
  }
  assert.equal(f.db.data.users[jid].limit, 7)
  assert.equal(f.db.data.users[jid].extension, 'keep')
  assert.equal(Object.hasOwn(f.db.data, 'lastReset'), false)
  assert.equal(f.writes.length, 1)
  assert.equal(Object.hasOwn(f.writes[0], 'lastReset'), false, 'flush must see rolled-back state')
  assert.equal((await f.service.resetLimits()).reset, true)
  assert.equal(f.db.data.users[jid].limit, 50)
})

test('main scheduler delegates catch-up to resetLimits and replaces its timer on reload', async () => {
  const source = readFileSync(path.join(root, 'main.js'), 'utf8')
  const fragment = source.slice(source.indexOf("console.log('⏱️ Auto reset system aktif')"), source.indexOf('// Quick Test'))
  const f = await fixture({ users: { [jid]: { limit: 7 } } })
  let calls = 0
  let sequence = 0
  const timers = new Map()
  const shared = { db: f.db }
  const service = f.service.createUserService({ getDatabase: async () => f.db, getOwnerJids: () => [], now: () => Date.UTC(2026, 10, 27, 5) })
  class NoonDate extends Date {
    constructor(...args) { super(...(args.length ? args : [Date.UTC(2026, 10, 27, 5)])) }
  }
  const sandbox = {
    global: shared, Date: NoonDate, Symbol,
    console: { log: () => {}, error: () => {} },
    setInterval: (fn, ms) => { const id = ++sequence; timers.set(id, { fn, ms }); return id },
    clearInterval: id => timers.delete(id),
    resetLimits: async () => { calls++; return service.resetLimits() }
  }
  runInNewContext(`(function () { ${fragment} })()`, sandbox)
  runInNewContext(`(function () { ${fragment} })()`, sandbox)
  assert.equal(timers.size, 1, 'reload must dispose the old reset interval')
  const timer = [...timers.values()][0]
  assert.equal(timer.ms, 60000)
  await timer.fn()
  assert.equal(calls, 1)
  assert.equal(f.db.data.users[jid].limit, 50)
  assert.equal(f.db.data.lastReset, '27/11/2026')
  await timer.fn()
  assert.equal(f.db.data.users[jid].limit, 50)
  assert.equal(f.writes.length, 1)
  assert.ok(source.indexOf('await runDailyLimitReset()') < source.indexOf('filesInit()\n'), 'startup catch-up must precede plugin loading')
  assert.ok(source.includes('await runDailyLimitReset()'), 'startup must not wait for midnight or the first interval')
})

test('ignored messages cannot poison existing EXP or limit in finally', async () => {
  for (const overrides of [
    { isGroup: false, chat: jid, text: 'halo', key: { remoteJid: jid, fromMe: false } },
    { key: { remoteJid: chat, fromMe: true } },
    { chat: 'status@broadcast', key: { remoteJid: 'status@broadcast', fromMe: false } },
    { isBaileys: true },
    { message: undefined }
  ]) {
    const f = await fixture({ users: { [jid]: { limit: 2, exp: 8 } } })
    await f.dispatch(f.message(overrides))
    assert.equal(f.db.data.users[jid].limit, 2)
    assert.equal(f.db.data.users[jid].exp, 8, 'early return must not add undefined EXP')
  }
})

test('plugin throw refunds its prepaid limit before a queued reset can begin', async () => {
  const entered = deferred()
  const hold = deferred()
  const plugins = {}
  const f = await fixture({ users: { [jid]: { limit: 2, exp: 0 } }, plugins })
  plugins['probe.js'] = command(async () => {
    entered.resolve()
    await hold.promise
    throw new Error('offline plugin failure')
  }, { limit: 1 })
  const running = f.dispatch(f.message())
  await entered.promise
  const prepaidWrites = f.writes.length
  const resetting = f.service.resetLimits()
  hold.resolve()
  await Promise.all([running, resetting])
  assert.ok(f.writes.slice(prepaidWrites).some(snapshot => snapshot.users[jid].limit === 2 && !snapshot.lastReset), 'refund must persist before the reset epoch changes')
  assert.equal(f.db.data.users[jid].limit, 50)
  assert.equal(f.replies.some(text => /Limit terpakai/.test(text)), false, 'do not report a refunded charge as consumed')
})

test('premium command permission agrees with helper expiry and permanent membership policy', async () => {
  for (const [membership, expected] of [
    [{ premium: true, premiumTime: 1 }, false],
    [{ premium: true, premiumTime: null }, true],
    [{ premium: true, premiumTime: 0 }, true],
    [{ premium: false, premiumTime: Date.now() + 60000 }, true]
  ]) {
    let calls = 0
    const f = await fixture({ users: { [jid]: { limit: 2, exp: 0, ...membership } }, plugins: {
      'probe.js': command(async () => { calls++ }, { limit: 1, premium: true })
    } })
    await f.dispatch(f.message())
    assert.equal(calls, Number(expected), JSON.stringify(membership))
    assert.equal(f.db.data.users[jid].limit, 2)
  }
})

test('startup load fails closed instead of replacing an unreadable database with empty defaults', async () => {
  const source = readFileSync(path.join(root, 'main.js'), 'utf8')
  const start = source.indexOf('global.loadDatabase =')
  const definition = source.slice(start, source.indexOf('\n};', start) + 3)
  const shared = { db: { data: null, read: async () => { throw new Error('invalid JSON fixture') } } }
  runInNewContext(definition, { global: shared, console: { error: () => {} }, setInterval, clearInterval })
  await assert.rejects(shared.loadDatabase(), /invalid JSON fixture/)
  assert.equal(shared.db.data, null)
  assert.equal(shared.db.READ, null)
  assert.match(source, /\nawait loadDatabase\(\);/, 'startup must await load before reset/persistence/network initialization')
})

test('queued reset blocks new messages until its durable write completes', async () => {
  const firstEntered = deferred()
  const releaseFirst = deferred()
  const resetEntered = deferred()
  const releaseReset = deferred()
  let heldReset = false
  let calls = 0
  const observed = []
  const plugins = {}
  const f = await fixture({ users: { [jid]: { limit: 4, exp: 0 } }, plugins, write: async database => {
    if (database.data.lastReset && !heldReset) {
      heldReset = true
      resetEntered.resolve()
      await releaseReset.promise
    }
  } })
  plugins['probe.js'] = command(async () => {
    calls++
    observed.push(f.db.data.users[jid].limit)
    if (calls === 1) { firstEntered.resolve(); await releaseFirst.promise }
  }, { limit: 1 })
  const first = f.dispatch(f.message())
  await firstEntered.promise
  const resetting = f.service.resetLimits()
  await tick()
  const second = f.dispatch(f.message())
  try {
    await tick()
    assert.equal(calls, 1, 'new traffic must not starve an already queued reset')
    releaseFirst.resolve()
    await resetEntered.promise
    assert.equal(calls, 1, 'new command must not see a reset before it is durable')
  } finally {
    releaseFirst.resolve()
    releaseReset.resolve()
    await Promise.all([first, resetting, second])
  }
  assert.deepEqual(observed, [3, 49])
  assert.equal(f.db.data.users[jid].limit, 49)
})

test('write failure prevents plugin admission and rolls back the debit', async () => {
  const plugins = {}
  let calls = 0
  let failWrite = false
  const f = await fixture({ users: { [jid]: { limit: 2, exp: 0 } }, plugins, write: async () => {
    if (failWrite) throw new Error('offline disk failure')
  } })
  await f.service.getUser(jid)
  failWrite = true
  plugins['probe.js'] = command(async () => { calls++ }, { limit: 1 })
  await f.dispatch(f.message())
  assert.equal(calls, 0)
  assert.equal(f.db.data.users[jid].limit, 2)
  failWrite = false
  assert.equal((await f.service.checkAndUseLimit(jid, 1)).ok, true, 'failed write must not poison the queue')
})

test('free/denied/invalid metadata commands never consume a limit', async () => {
  for (const metadata of [
    { limit: false }, { limit: 0 }, {},
    { limit: 1, owner: true }, { limit: 1, level: 99 },
    { limit: -1 }, { limit: '1' }, { limit: NaN }, { limit: 1.5 }
  ]) {
    let calls = 0
    const f = await fixture({ users: { [jid]: { limit: 2, exp: 0 } }, plugins: {
      'probe.js': command(async () => { calls++ }, metadata)
    } })
    await f.dispatch(f.message())
    const free = metadata.limit == null || metadata.limit === false || metadata.limit === 0
    assert.equal(calls, free ? 1 : 0)
    assert.equal(f.db.data.users[jid].limit, 2)
  }
})

test('numeric strings normalize but corrupt balances fail closed without free replacement', async () => {
  for (const limit of ['2', null, -1, true, NaN, Infinity]) {
    let calls = 0
    const f = await fixture({ users: { [jid]: { limit, exp: 8, extension: { keep: true } } }, plugins: {
      'probe.js': command(async () => { calls++ }, { limit: 1 })
    } })
    await f.dispatch(f.message())
    assert.equal(calls, limit === '2' ? 1 : 0)
    assert.ok(Object.is(f.db.data.users[jid].limit, limit === '2' ? 1 : limit))
    assert.equal(f.db.data.users[jid].extension.keep, true)
    assert.ok(Number.isFinite(f.db.data.users[jid].exp))
  }
})

test('activity failures release the reset barrier and nested resets fail instead of deadlocking', async () => {
  const f = await fixture({ users: { [jid]: { limit: 2 } } })
  await assert.rejects(f.service.withDatabaseActivity(async () => {
    await f.service.withDatabaseActivity(async () => {
      await assert.rejects(f.service.resetLimits(), error => error.code === 'RESET_DURING_ACTIVITY')
      throw new Error('activity fixture failure')
    })
  }), /activity fixture failure/)
  assert.equal((await f.service.resetLimits()).reset, true)
})

test('unresolved LID stays distinct instead of fabricating a phone-number identity', async () => {
  const lid = '7001@lid'
  let observed
  const f = await fixture({ plugins: { 'probe.js': command(async m => { observed = m.sender }, { limit: 1 }) } })
  await f.dispatch(f.message({ sender: lid, key: { remoteJid: chat, participant: lid, fromMe: false } }))
  assert.equal(observed, lid)
  assert.equal(f.db.data.users[lid].limit, 19)
  assert.equal(Object.hasOwn(f.db.data.users, '7001@s.whatsapp.net'), false)
})
