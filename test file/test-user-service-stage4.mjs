import assert from 'node:assert/strict'
import test from 'node:test'
import { createUserService } from '../lib/user-service.js'

const jid = '1001@s.whatsapp.net'
const tick = () => new Promise(resolve => setImmediate(resolve))

function fixture({ users = {}, owner = [], now = () => Date.UTC(2026, 10, 27, 5), write } = {}) {
  const db = {
    data: { users: structuredClone(users) },
    writes: 0,
    async write() {
      if (write) await write(db)
      db.writes++
    },
  }
  const service = createUserService({
    getDatabase: async () => db,
    getOwnerJids: () => owner,
    now,
  })
  return { db, service }
}

test('transactUser serializes same-JID mutations without losing money, limit, or lastclaim', async () => {
  const entered = {}
  const release = {}
  let sequence = 0
  const f = fixture({ users: { [jid]: { money: 0, limit: 10, lastclaim: 0 } } })

  const run = label => f.service.transactUser(jid, async user => {
    entered[label] = true
    await (release[label] ||= new Promise(resolve => { release[label + 'Resolve'] = resolve }))
    user.money += 1
    user.limit -= 1
    user.lastclaim += 1
    user.sequence = ++sequence
  })

  const first = run('first')
  await tick()
  const second = run('second')
  await tick()
  assert.equal(entered.first, true)
  assert.equal(entered.second, undefined, 'the second mutator must wait for the per-user queue')

  release.firstResolve()
  await tick()
  assert.equal(entered.second, true)
  release.secondResolve()
  const [firstSnapshot, secondSnapshot] = await Promise.all([first, second])

  assert.equal(f.db.data.users[jid].money, 2)
  assert.equal(f.db.data.users[jid].limit, 8)
  assert.equal(f.db.data.users[jid].lastclaim, 2)
  assert.equal(firstSnapshot.money, 1)
  assert.equal(secondSnapshot.money, 2)
  secondSnapshot.money = 999
  assert.equal(f.db.data.users[jid].money, 2, 'returned snapshots must not expose the database record')
})

test('cancelled mutation returns a cancellation snapshot and performs no write', async () => {
  const f = fixture({ users: { [jid]: { money: 10, bank: 4, limit: 7, lastclaim: 123 } } })
  const before = structuredClone(f.db.data.users[jid])

  const result = await f.service.transactUser(jid, user => {
    user.money += 100
    user.bank -= 4
    return { cancelled: true, reason: 'COOLDOWN_ACTIVE' }
  })

  assert.equal(result.cancelled, true)
  assert.equal(result.committed, false)
  assert.equal(result.reason, 'COOLDOWN_ACTIVE')
  assert.deepEqual(f.db.data.users[jid], before)
  assert.equal(f.db.writes, 0)
})

test('transactUser rejects NaN, non-finite, and string balance values without writing', async () => {
  for (const field of ['limit', 'money', 'exp', 'bank']) {
    for (const value of [NaN, Infinity, -Infinity, '12', 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      const f = fixture({ users: { [jid]: { money: 10, bank: 4, exp: 2, limit: 7 } } })
      const before = structuredClone(f.db.data.users[jid])
      await assert.rejects(
        f.service.transactUser(jid, user => { user[field] = value }),
        error => error.code === 'INVALID_BALANCE' && error.message.includes(field),
      )
      assert.deepEqual(f.db.data.users[jid], before, `${field}=${String(value)} must not be persisted`)
      assert.equal(f.db.writes, 0)
    }
  }
})

test('createIfMissing false does not initialize an unregistered user', async () => {
  const f = fixture()
  const result = await f.service.transactUser(jid, user => { user.money += 1 }, { createIfMissing: false })
  assert.equal(result, null)
  assert.equal(Object.hasOwn(f.db.data.users, jid), false)
  assert.equal(f.db.writes, 0)
})

test('transactUser initializes full defaults by default and returns a detached snapshot', async () => {
  const f = fixture()
  const result = await f.service.transactUser(jid, user => { user.money = 3 })
  assert.equal(result.limit, 20)
  assert.equal(result.level, 1)
  assert.equal(result.money, 3)
  assert.equal(f.db.data.users[jid].money, 3)
  result.money = 99
  assert.equal(f.db.data.users[jid].money, 3)
})

test('failed transaction write rolls back only its balance deltas and allows retry', async () => {
  let fail = false
  let enteredResolve
  let releaseResolve
  const entered = new Promise(resolve => { enteredResolve = resolve })
  const release = new Promise(resolve => { releaseResolve = resolve })
  const f = fixture({
    users: { [jid]: { money: 10, limit: 5, lastclaim: 0 } },
    write: async () => {
      if (!fail) return
      enteredResolve()
      await release
      throw new Error('injected persist failure')
    },
  })
  fail = true
  const pending = f.service.transactUser(jid, user => {
    user.money += 2
    user.limit -= 1
  })
  await entered
  f.db.data.users[jid].money += 5
  f.db.data.users[jid].limit += 2
  releaseResolve()
  await assert.rejects(pending, /injected persist failure/)
  assert.equal(f.db.data.users[jid].money, 15)
  assert.equal(f.db.data.users[jid].limit, 7)

  fail = false
  const retried = await f.service.transactUser(jid, user => { user.lastclaim += 1 })
  assert.equal(retried.lastclaim, 1)
  assert.equal(f.db.data.users[jid].lastclaim, 1)
})

test('listUsersSnapshot returns flat JID-tagged clones and skips corrupt entries', async () => {
  const valid = {
    money: 10,
    limit: 5,
    exp: 3,
    bank: 0,
    premium: true,
    premiumTime: 0,
    extension: { nested: { keep: true } },
  }
  const f = fixture({
    owner: [jid],
    users: {
      [jid]: valid,
      '1002@lid': { money: 4, limit: 2, exp: 0, bank: 1 },
      '': { money: 999 },
      'not-a-jid': { money: 999 },
      nullRecord: null,
      undefinedRecord: undefined,
      arrayRecord: [],
      primitiveRecord: 4,
    },
  })

  const list = await f.service.listUsersSnapshot({ withEntitlement: true })
  assert.deepEqual(list.map(user => user.jid), [jid, '1002@lid'])
  assert.equal(list.find(user => user.jid === jid).entitlement, 'owner')
  assert.deepEqual(list.find(user => user.jid === jid).extension, valid.extension)

  list[0].money = 0
  list[0].extension.nested.keep = false
  assert.equal(f.db.data.users[jid].money, 10)
  assert.equal(f.db.data.users[jid].extension.nested.keep, true)
  assert.equal(f.db.writes, 0, 'snapshot listing must be read-only')
})
