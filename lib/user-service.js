/**
 * User/limit operations for the existing lowdb schema. Importing has no I/O.
 * Public I/O operations are async; mutations persist with db.write(). Read-only
 * peekUser/existing-only entitlement queries never initialize or write users.
 * Only callers using this service share its locks: legacy direct writes and
 * other OS processes are NOT protected. No scheduler is started by this module.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

const REGISTRY_KEY = Symbol.for('bot.user-service.queues.v1');
const registry = globalThis[REGISTRY_KEY] || (globalThis[REGISTRY_KEY] = new WeakMap());
const CONTEXT_KEY = Symbol.for('bot.user-service.activity-context.v1');
const activityContext = globalThis[CONTEXT_KEY] || (globalThis[CONTEXT_KEY] = new AsyncLocalStorage());
const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const USER_JID_PATTERN = /^\d+@(s\.whatsapp\.net|lid)$/;
const BALANCE_FIELDS = Object.freeze(['limit', 'money', 'exp', 'bank']);

// Same field names and values as lib/database.js:4-139. The jid-only API has no
// message display name: use the local part for NEW users, never overwrite a name.
const DEFAULT_USER = Object.freeze({
  exp: 0, money: 0, level: 1, limit: 20, age: -1, regTime: -1,
  afk: -1, afkReason: '', warn: 0, role: 'Newbie', premium: false,
  premiumTime: 0, registered: false, banned: false, autolevelup: false,
  bibitapel: 0, bibitjeruk: 0, bibitdurian: 0, bibitmangga: 0, bibitpisang: 0,
  apel: 0, jeruk: 0, durian: 0, mangga: 0, pisang: 0,
  banteng: 0, harimau: 0, gajah: 0, kambing: 0, panda: 0, buaya: 0,
  kerbau: 0, sapi: 0, monyet: 0, babihutan: 0, babi: 0, ayam: 0,
  ikan: 0, lele: 0, nila: 0, bawal: 0, udang: 0, paus: 0, kepiting: 0,
  sword: 0, pickaxe: 0, axe: 0, fishingrod: 0, armor: 0, atm: 0,
  sworddurability: 0, pickaxedurability: 0, axedurability: 0,
  fishingroddurability: 0, armordurability: 0, fullatm: 0,
  potion: 0, string: 0, wood: 0, rock: 0, coal: 0, iron: 0,
  diamond: 0, emerald: 0, trash: 0, common: 0, uncommon: 0, mythic: 0, legendary: 0,
  ayambakar: 0, ayamgoreng: 0, oporayam: 0, gulaiayam: 0, steak: 0,
  rendang: 0, babipanggang: 0, ikanbakar: 0, lelebakar: 0, nilabakar: 0,
  bawalbakar: 0, udangbakar: 0, pausbakar: 0, kepitingbakar: 0,
  lastadventure: 0, lastbansos: 0, lastberburu: 0, lastdagang: 0, lastduel: 0,
  lastrampok: 0, lastmining: 0, lastnebang: 0, lastnguli: 0,
  lastclaim: 0, lastweekly: 0, lastmonthly: 0, lastenergy: 0,
  health: 100, maxhealth: 100, stamina: 100, mana: 50, energy: 100,
  gold: 0, bank: 0, horse: 0, horseexp: 0, bait: 0, fertilizer: 0,
});

function failure(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function validateJid(jid) {
  // Keep PN and LID distinct. Resolve LID->PN at ingress; never guess a mapping.
  if (typeof jid !== 'string' || !USER_JID_PATTERN.test(jid)) {
    throw failure('INVALID_JID', 'Expected a canonical user JID (PN or LID).');
  }
}

function getQueue(db) {
  let queue = registry.get(db);
  if (!queue) {
    queue = { users: new Map(), transaction: Promise.resolve() };
    registry.set(db, queue);
  }
  return queue;
}

function serialize(queue, key, task) {
  const previous = key === null ? queue.transaction : queue.users.get(key) || Promise.resolve();
  const operation = previous.then(task);
  const tail = operation.then(() => undefined, () => undefined);
  if (key === null) queue.transaction = tail;
  else {
    queue.users.set(key, tail);
    tail.then(() => { if (queue.users.get(key) === tail) queue.users.delete(key); });
  }
  return operation;
}

// Shared message leases allow commands to overlap, but a queued reset blocks
// NEW messages and waits for existing all/before/command/after/finally work.
// This is a lifecycle barrier, not a transaction lock held over network I/O.
function drainActivities(gate) {
  if (gate.exclusive) return;
  while (gate.pending.length) {
    const next = gate.pending[0];
    if (next.exclusive && gate.active) return;
    gate.pending.shift();
    gate.active++;
    gate.exclusive = next.exclusive;
    let released = false;
    next.resolve(() => {
      if (released) return;
      released = true;
      gate.active--;
      if (next.exclusive) gate.exclusive = false;
      drainActivities(gate);
    });
    if (next.exclusive) return;
  }
}

function enterActivity(queue, exclusive) {
  const gate = queue.activity || (queue.activity = { active: 0, exclusive: false, pending: [] });
  return new Promise(resolve => {
    gate.pending.push({ exclusive, resolve });
    drainActivities(gate);
  });
}

function prepareUser(users, jid) {
  const existing = hasOwn(users, jid) ? users[jid] : undefined;
  if (existing !== undefined && !isRecord(existing)) {
    throw failure('INVALID_USER', `Invalid user record: ${jid}`);
  }
  const user = { ...existing };
  const defaults = { name: jid.split('@')[0], ...DEFAULT_USER };
  for (const [key, value] of Object.entries(defaults)) {
    if (!hasOwn(user, key)) user[key] = value;
  }
  return user;
}

function userChanges(users, jid, user) {
  if (!hasOwn(users, jid)) return [{ target: users, key: jid, value: user }];
  const current = users[jid];
  const keys = new Set([...Object.keys(current), ...Object.keys(user)]);
  return [...keys]
    .filter(key => !hasOwn(user, key) || !hasOwn(current, key) || !Object.is(current[key], user[key]))
    .map(key => hasOwn(user, key)
      ? { target: current, key, value: user[key] }
      : { target: current, key, delete: true });
}

async function commit(db, changes) {
  if (!changes.length) return;
  const undo = changes.map(({ target, key, value, delete: remove }) => ({
    target, key, applied: remove ? undefined : value, removed: remove,
    descriptor: Object.getOwnPropertyDescriptor(target, key),
  }));
  try {
    for (const { target, key, value, delete: remove } of changes) {
      if (remove) delete target[key];
      else Object.defineProperty(target, key, { value, writable: true, enumerable: true, configurable: true });
    }
    await db.write();
  } catch (error) {
    for (const { target, key, descriptor, applied, removed } of undo.reverse()) {
      const current = target[key];
      const unchanged = removed ? !hasOwn(target, key) : Object.is(current, applied);
      if (unchanged) {
        if (descriptor) Object.defineProperty(target, key, descriptor);
        else delete target[key];
      } else if (!removed && BALANCE_FIELDS.includes(key) && descriptor) {
        // Legacy rewards can arrive during db.write(). Undo this operation's
        // delta (previous - applied), never overwrite the current balance.
        const previous = typeof descriptor.value === 'string' && /^\d+$/.test(descriptor.value.trim())
          ? Number(descriptor.value) : descriptor.value;
        if (Number.isSafeInteger(previous) && Number.isSafeInteger(applied) &&
          Number.isSafeInteger(current) && Number.isSafeInteger(current + (previous - applied))) {
          target[key] = current + (previous - applied);
        }
      }
    }
    throw error;
  }
}

async function defaultDatabase() {
  if (globalThis.db && globalThis.db.data == null && typeof globalThis.loadDatabase === 'function') {
    await globalThis.loadDatabase();
  }
  return globalThis.db;
}

function positiveAmount(amount) {
  if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount <= 0) {
    throw failure('INVALID_AMOUNT', 'Amount must be a positive safe integer Number.');
  }
}

function balance(value) {
  // Automatic compatibility for historical numeric strings, not null/boolean.
  const number = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value;
  if (typeof number !== 'number' || !Number.isSafeInteger(number) || number < 0) {
    throw failure('INVALID_LIMIT', 'Stored limit must be a nonnegative safe integer; corrupt data is not replaced with a free balance.');
  }
  return number;
}

function validateTransactionBalances(user) {
  for (const field of BALANCE_FIELDS) {
    const value = user[field];
    if (!Number.isFinite(value) || !Number.isSafeInteger(value) || value < 0) {
      throw failure('INVALID_BALANCE', `${field} must be a nonnegative safe integer Number.`);
    }
  }
}

function cancellationSignal(result) {
  if (result === false || result === null) return { cancelled: true };
  if (!isRecord(result)) return null;
  if (result.cancelled === true || result.cancel === true || result.noCommit === true ||
    result.commit === false || result.committed === false || result.ok === false) return result;
  return null;
}

function cancelledSnapshot(user, signal) {
  const snapshot = structuredClone(user);
  snapshot.cancelled = true;
  snapshot.committed = false;
  if (hasOwn(signal, 'reason')) snapshot.reason = structuredClone(signal.reason);
  if (hasOwn(signal, 'code')) snapshot.code = structuredClone(signal.code);
  return snapshot;
}

function defaultOwners() {
  const owners = (globalThis.owner || []).map(entry => Array.isArray(entry) ? entry[0] : entry);
  const self = globalThis.conn && globalThis.conn.user;
  if (self) owners.push(self.jid || self.id);
  return owners;
}

function ownerJid(value) {
  if (typeof value !== 'string') return '';
  if (/^\d+$/.test(value)) return `${value}@s.whatsapp.net`;
  return value.replace(/:\d+(?=@)/, '');
}

function entitlement(jid, user, owners, now) {
  if (owners.some(owner => ownerJid(owner) === jid)) return 'owner';
  const time = user.premiumTime;
  if (typeof time === 'number' && Number.isFinite(time) && time > now) return 'premium';
  // JSON.stringify(Infinity) in the old addprem command becomes null. Retain
  // that legacy permanent membership only with an explicit premium=true flag.
  if (user.premium === true && (time === Infinity || time === null || time === 0)) return 'premium';
  return null;
}

function dateKey(marker) {
  if (typeof marker !== 'string') throw failure('INVALID_RESET_DATE', 'lastReset must be an id-ID calendar date.');
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(marker);
  if (!match) throw failure('INVALID_RESET_DATE', 'Unrecognized lastReset; refusing a possible duplicate reset.');
  const [, day, month, year] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw failure('INVALID_RESET_DATE', 'Invalid calendar date in lastReset.');
  }
  return date.getTime();
}

/**
 * Optional injection for tests/another loaded lowdb instance. `now` returns epoch
 * milliseconds; getOwnerJids returns an array of owner numbers or full JIDs.
 * New-user limit=20 follows lib/database.js; dailyLimit=50 follows main.js.
 */
export function createUserService({ getDatabase = defaultDatabase, getOwnerJids = defaultOwners, now = Date.now, dailyLimit = 50 } = {}) {
  positiveAmount(dailyLimit);
  function currentTime() {
    const time = now();
    if (typeof time !== 'number' || !Number.isFinite(time) || Number.isNaN(new Date(time).getTime())) {
      throw failure('INVALID_TIME', 'now() must return valid epoch milliseconds.');
    }
    return time;
  }
  async function loadedDatabase() {
    const db = await getDatabase();
    if (!db || !isRecord(db.data) || !isRecord(db.data.users) || typeof db.write !== 'function') {
      throw failure('DATABASE_NOT_READY', 'Loaded lowdb data.users and db.write() are required.');
    }
    return db;
  }
  async function transaction(jid, work, database) {
    if (jid !== null) validateJid(jid);
    const db = database || await loadedDatabase();
    const queue = getQueue(db);
    // Global commit lock also protects reset and asynchronous persistence from
    // crossing another user's transaction. Per-JID queues are shared on reload.
    const execute = () => serialize(queue, null, () => work(db));
    return jid === null ? execute() : serialize(queue, jid, execute);
  }

  async function withDatabaseActivity(work) {
    const db = await loadedDatabase();
    const inherited = activityContext.getStore();
    if (inherited?.active && inherited.db === db) return work();
    const release = await enterActivity(getQueue(db), false);
    const activity = { db, active: true };
    try {
      return await activityContext.run(activity, work);
    } finally {
      activity.active = false;
      release();
    }
  }

  async function getUser(jid) {
    validateJid(jid);
    return transaction(jid, async db => {
      const user = prepareUser(db.data.users, jid);
      const snapshot = structuredClone(user);
      await commit(db, userChanges(db.data.users, jid, user));
      return snapshot;
    });
  }

  /** Existing record snapshot with optional entitlement: no defaults, initialization or persistence. */
  async function peekUser(jid, { withEntitlement = false } = {}) {
    validateJid(jid);
    return transaction(jid, db => {
      const users = db.data.users;
      const existing = hasOwn(users, jid) ? users[jid] : null;
      if (!isRecord(existing)) return null;
      const user = structuredClone(existing);
      return withEntitlement ? { user, entitlement: entitlement(jid, user, getOwnerJids(), currentTime()) } : user;
    });
  }

  /**
   * Run a synchronous or async user mutator on an isolated clone, then commit
   * the complete user atomically. A false result or an object carrying a
   * cancellation flag skips persistence and returns the unchanged snapshot.
   */
  async function transactUser(jid, mutatorFn, { createIfMissing = true } = {}) {
    validateJid(jid);
    if (typeof mutatorFn !== 'function') throw failure('INVALID_MUTATOR', 'mutatorFn must be a function.');
    if (typeof createIfMissing !== 'boolean') {
      throw failure('INVALID_OPTION', 'createIfMissing must be a boolean.');
    }
    return transaction(jid, async db => {
      const users = db.data.users;
      if (!hasOwn(users, jid) && !createIfMissing) return null;
      if (hasOwn(users, jid) && !isRecord(users[jid])) {
        if (!createIfMissing) return null;
        throw failure('INVALID_USER', `Invalid user record: ${jid}`);
      }
      // Deep-clone before handing the record to caller code. This keeps nested
      // RPG state isolated even when the mutator cancels or throws.
      const user = structuredClone(prepareUser(users, jid));
      const before = structuredClone(user);
      const result = await mutatorFn(user);
      const signal = cancellationSignal(result);
      if (signal) return cancelledSnapshot(before, signal);
      validateTransactionBalances(user);
      await commit(db, userChanges(users, jid, user));
      return structuredClone(user);
    });
  }

  /** Read-only, deep-cloned user entries with a canonical `jid` property. */
  async function listUsersSnapshot({ withEntitlement = false } = {}) {
    return transaction(null, db => {
      const users = db.data.users;
      const owners = withEntitlement ? getOwnerJids() : null;
      const time = withEntitlement ? currentTime() : null;
      const snapshots = [];
      for (const jid of Object.keys(users)) {
        if (!USER_JID_PATTERN.test(jid) || !isRecord(users[jid])) continue;
        try {
          const user = structuredClone(users[jid]);
          const snapshot = { ...user, jid };
          if (withEntitlement) snapshot.entitlement = entitlement(jid, user, owners, time);
          snapshots.push(snapshot);
        } catch {
          // A malformed/uncloneable record must not hide valid users from a
          // read-only aggregate or abort the caller's command.
        }
      }
      return snapshots;
    });
  }

  // Keep the initializing default for dispatcher callers. UI target lookups
  // must opt into existingOnly so a missing/deleted target is not recreated.
  async function getEntitlement(jid, { existingOnly = false } = {}) {
    const user = await (existingOnly ? peekUser(jid) : getUser(jid));
    return user ? entitlement(jid, user, getOwnerJids(), currentTime()) : null;
  }

  /** Atomic entitlement check + optional debit. */
  async function authorizeAndUseLimit(jid, amount = 0, { requirePremium = false } = {}) {
    if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount < 0) {
      throw failure('INVALID_AMOUNT', 'Amount must be a nonnegative safe integer Number.');
    }
    return transaction(jid, async db => {
      const user = prepareUser(db.data.users, jid);
      user.limit = balance(user.limit);
      const unlimited = entitlement(jid, user, getOwnerJids(), currentTime());
      const entitled = !requirePremium || Boolean(unlimited);
      const ok = entitled && (Boolean(unlimited) || user.limit >= amount);
      const used = ok && !unlimited ? amount : 0;
      user.limit -= used;
      await commit(db, userChanges(db.data.users, jid, user));
      return {
        ok,
        reason: ok ? null : !entitled ? 'PREMIUM_REQUIRED' : 'INSUFFICIENT_LIMIT',
        used, remaining: user.limit, unlimited,
      };
    });
  }

  /** Atomic admission + debit. Insufficient balance returns ok:false, not an exception. */
  async function checkAndUseLimit(jid, amount) {
    positiveAmount(amount);
    return authorizeAndUseLimit(jid, amount);
  }

  /** Returns the new numeric balance; invalid input/write failure rejects. */
  async function addLimit(jid, amount) {
    positiveAmount(amount);
    return transaction(jid, async db => {
      const user = prepareUser(db.data.users, jid);
      const next = balance(user.limit) + amount;
      if (!Number.isSafeInteger(next)) throw failure('LIMIT_OVERFLOW', 'Result exceeds the safe integer limit.');
      user.limit = next;
      await commit(db, userChanges(db.data.users, jid, user));
      return next;
    });
  }

  /** Refund an existing user only; missing/invalid records are a silent null no-op. */
  async function refundLimit(jid, amount) {
    positiveAmount(amount);
    return transaction(jid, async db => {
      if (!hasOwn(db.data.users, jid) || !isRecord(db.data.users[jid])) {
        return null;
      }
      const user = { ...db.data.users[jid], limit: balance(db.data.users[jid].limit) };
      const next = user.limit + amount;
      if (!Number.isSafeInteger(next)) throw failure('LIMIT_OVERFLOW', 'Result exceeds the safe integer limit.');
      user.limit = next;
      await commit(db, userChanges(db.data.users, jid, user));
      return next;
    });
  }

  /** Delete one account in the same per-JID/global commit queues as refunds. */
  async function deleteUser(jid) {
    validateJid(jid);
    return transaction(jid, async db => {
      const users = db.data.users;
      if (!hasOwn(users, jid)) return false;
      await commit(db, [{ target: users, key: jid, delete: true }]);
      return true;
    });
  }

  /**
   * Catch up once for the current Asia/Jakarta day, at ANY time of day.
   * Replaces the shared balance with dailyLimit (old policy); skips owners and
   * active/permanent premium. Reuses root lastReset in its existing id-ID format.
   * The balance changes and marker are persisted together. Failure rolls both
   * back in memory and rejects, so a later call can retry. No timer is installed.
   */
  async function resetLimits() {
    const database = await loadedDatabase();
    const initialTime = currentTime();
    const initialDate = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta' }).format(new Date(initialTime));
    if (hasOwn(database.data, 'lastReset') && dateKey(database.data.lastReset) >= dateKey(initialDate)) {
      return { reset: false, date: initialDate, total: 0, limit: dailyLimit };
    }
    const activity = activityContext.getStore();
    if (activity?.active && activity.db === database) {
      throw failure('RESET_DURING_ACTIVITY', 'Schedule reset outside the active message handler to avoid a self-deadlock.');
    }
    const release = await enterActivity(getQueue(database), true);
    try {
      return await transaction(null, async db => {
      const time = currentTime();
      const today = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta' }).format(new Date(time));
      if (hasOwn(db.data, 'lastReset') && dateKey(db.data.lastReset) >= dateKey(today)) {
        return { reset: false, date: today, total: 0, limit: dailyLimit };
      }
      const owners = getOwnerJids();
      const changes = [];
      let total = 0;
      for (const jid of Object.keys(db.data.users)) {
        if (!/^\d+@(s\.whatsapp\.net|lid)$/.test(jid) || !isRecord(db.data.users[jid])) continue;
        const user = prepareUser(db.data.users, jid);
        if (entitlement(jid, user, owners, time)) continue;
        user.limit = dailyLimit;
        changes.push(...userChanges(db.data.users, jid, user));
        total++;
      }
      changes.push({ target: db.data, key: 'lastReset', value: today });
      await commit(db, changes);
      return { reset: true, date: today, total, limit: dailyLimit };
      }, database);
    } finally {
      release();
    }
  }

  /**
   * Owner-initiated reset-all policy (no daily marker/entitlement filtering).
   * A command inside a message lease receives a completion ticket and must
   * return before awaiting it; the exclusive barrier runs after that lease
   * exits, blocks new messages, then commits valid user records.
   */
  async function resetAllLimits(limit = 25) {
    positiveAmount(limit);
    const database = await loadedDatabase();
    const queue = getQueue(database);
    const run = async release => {
      try {
        return await transaction(null, async db => {
          const changes = [];
          let total = 0;
          for (const jid of Object.keys(db.data.users)) {
            if (!USER_JID_PATTERN.test(jid) || !isRecord(db.data.users[jid])) continue;
            const user = { ...db.data.users[jid], limit };
            changes.push(...userChanges(db.data.users, jid, user));
            total++;
          }
          await commit(db, changes);
          return { reset: true, total, limit };
        }, database);
      } finally {
        release();
      }
    };

    const activity = activityContext.getStore();
    if (activity?.active && activity.db === database) {
      const completion = enterActivity(queue, true).then(run);
      return { scheduled: true, completion };
    }
    return { scheduled: false, result: await run(await enterActivity(queue, true)) };
  }

  // Even legacy periodic snapshots must not serialize a staged change that
  // another helper operation may still roll back after a failed write.
  async function flushDatabase() {
    return transaction(null, db => db.write());
  }

  return Object.freeze({ getUser, peekUser, transactUser, listUsersSnapshot, getEntitlement, authorizeAndUseLimit, checkAndUseLimit, addLimit, refundLimit, deleteUser, resetLimits, resetAllLimits, withDatabaseActivity, flushDatabase });
}

const service = createUserService();
export const getUser = jid => service.getUser(jid);
export const peekUser = (jid, options) => service.peekUser(jid, options);
export const transactUser = (jid, mutatorFn, options) => service.transactUser(jid, mutatorFn, options);
export const listUsersSnapshot = options => service.listUsersSnapshot(options);
export const getEntitlement = (jid, options) => service.getEntitlement(jid, options);
export const authorizeAndUseLimit = (jid, amount, options) => service.authorizeAndUseLimit(jid, amount, options);
export const checkAndUseLimit = (jid, amount) => service.checkAndUseLimit(jid, amount);
export const addLimit = (jid, amount) => service.addLimit(jid, amount);
export const refundLimit = (jid, amount) => service.refundLimit(jid, amount);
export const deleteUser = jid => service.deleteUser(jid);
export const resetLimits = () => service.resetLimits();
export const resetAllLimits = limit => service.resetAllLimits(limit);
export const withDatabaseActivity = work => service.withDatabaseActivity(work);
export const flushDatabase = () => service.flushDatabase();
export default service;
