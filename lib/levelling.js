export const growth = Math.pow(Math.PI / Math.E, 1.618) * Math.E * .75

export function xpRange(level, multiplier = global.multiplier || 6) {
  if (level < 0) throw new TypeError('level tidak boleh negatif')
  level = Math.floor(level)
  let min = level === 0 ? 0 : Math.round(Math.pow(level, growth) * multiplier) + 1
  let max = Math.round(Math.pow(level + 1, growth) * multiplier)
  return { min, max, xp: max - min }
}

export function findLevel(xp, multiplier = global.multiplier || 6) {
  if (xp === Infinity) return Infinity
  if (isNaN(xp)) return NaN
  if (xp <= 0) return -1
  let level = 0
  do level++
  while (xpRange(level, multiplier).min <= xp)
  return --level
}

export function canLevelUp(level, xp, multiplier = global.multiplier || 6) {
  if (level < 0) return false
  if (xp === Infinity) return true
  if (isNaN(xp) || xp <= 0) return false
  return level < findLevel(xp, multiplier)
}

export function getRoleByLevel(level) {
  return level <= 2 ? 'Newbie ㋡'
    : level <= 4 ? 'Beginner 1 ⚊¹'
    : level <= 6 ? 'Beginner 2 ⚊²'
    : level <= 8 ? 'Beginner 3 ⚊³'
    : level <= 10 ? 'Beginner 4 ⚊⁴'
    : level <= 20 ? 'Adventurer 1 ⚌¹'
    : level <= 30 ? 'Adventurer 2 ⚌²'
    : level <= 40 ? 'Adventurer 3 ⚌³'
    : level <= 50 ? 'Adventurer 4 ⚌⁴'
    : level <= 60 ? 'Adventurer 5 ⚌⁵'
    : level <= 70 ? 'Fighter 1 ☰¹'
    : level <= 80 ? 'Fighter 2 ☰²'
    : level <= 90 ? 'Fighter 3 ☰³'
    : level <= 100 ? 'Fighter 4 ☰⁴'
    : level <= 110 ? 'Fighter 5 ☰⁵'
    : level <= 120 ? 'Brigand 1 ≣¹'
    : level <= 130 ? 'Brigand 2 ≣²'
    : level <= 140 ? 'Brigand 3 ≣³'
    : level <= 150 ? 'Brigand 4 ≣⁴'
    : level <= 160 ? 'Brigand 5 ≣⁵'
    : level <= 170 ? 'Swordsman 1 ﹀¹'
    : level <= 180 ? 'Swordsman 2 ﹀²'
    : level <= 190 ? 'Swordsman 3 ﹀³'
    : level <= 200 ? 'Swordsman 4 ﹀⁴'
    : level <= 210 ? 'Swordsman 5 ﹀⁵'
    : level <= 220 ? 'Brigand 1 ︾¹'
    : level <= 230 ? 'Brigand 2 ︾²'
    : level <= 240 ? 'Brigand 3 ︾³'
    : level <= 250 ? 'Brigand 4 ︾⁴'
    : level <= 260 ? 'Brigand 5 ︾⁵'
    : level <= 270 ? '2nd Lt. Grade 1 ♢¹'
    : level <= 280 ? '2nd Lt. Grade 2 ♢²'
    : level <= 290 ? '2nd Lt. Grade 3 ♢³'
    : level <= 300 ? '2nd Lt. Grade 4 ♢⁴'
    : level <= 310 ? '2nd Lt. Grade 5 ♢⁵'
    : level <= 320 ? '1st Lt. Grade 1 ♢♢¹'
    : level <= 330 ? '1st Lt. Grade 2 ♢♢²'
    : level <= 340 ? '1st Lt. Grade 3 ♢♢³'
    : level <= 350 ? '1st Lt. Grade 4 ♢⁴'
    : level <= 360 ? '1st Lt. Grade 5 ♢⁵'
    : level <= 370 ? 'Major Grade 1 ✷¹'
    : level <= 380 ? 'Major Grade 2 ✷²'
    : level <= 390 ? 'Major Grade 3 ✷³'
    : level <= 400 ? 'Major Grade 4 ✷⁴'
    : level <= 410 ? 'Major Grade 5 ✷⁵'
    : level <= 420 ? 'Colonel Grade 1 ✷✷¹'
    : level <= 430 ? 'Colonel Grade 2 ✷✷²'
    : level <= 440 ? 'Colonel Grade 3 ✷✷³'
    : level <= 450 ? 'Colonel Grade 4 ✷✷⁴'
    : level <= 460 ? 'Colonel Grade 5 ✷✷⁵'
    : level <= 470 ? 'Brigadier Early ✰'
    : level <= 480 ? 'Brigadier Silver ✩'
    : level <= 490 ? 'Brigadier Gold ✯'
    : level <= 500 ? 'Brigadier Platinum ✬'
    : level <= 600 ? 'Brigadier Diamond ✪'
    : level <= 700 ? 'Hero'
    : level <= 800 ? 'Paladin'
    : level <= 900 ? 'Legend'
    : level <= 1000 ? 'Demigod'
    : '𖤐 G O D 𖤐'
}

export function setLevelFromExp(user, multiplier = global.multiplier || 6) {
  if (!user || typeof user.exp !== 'number') return false
  let before = user.level || 0
  let next = findLevel(user.exp, multiplier)
  if (next < 0) next = 0
  user.level = next
  return before !== user.level
}

export async function addExpAndCheckLevel(m, conn, exp = 500) {
  let user = global.db.data.users[m.sender]
  user.exp += exp
  let before = user.level
  while (canLevelUp(user.level, user.exp)) user.level++
  if (before !== user.level) {
    await conn.sendMessage(m.chat, {
      text: `🎉 Selamat! Level kamu naik ke *${user.level}*! 🎊`,
      mentions: [m.sender]
    }, { quoted: m })
  }
}