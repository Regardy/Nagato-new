import assert from 'node:assert/strict'
import { installButtonCompatibility, buttonReplyId, normalizeButtons } from '../lib/button-compat.js'

const basic = normalizeButtons([
  { quickReplyButton: { displayText: 'Menu', id: '.menu' } },
  { urlButton: { displayText: 'Web', url: 'https://example.org' } },
  { name: 'single_select', buttonParamsJson: { sections: [{ rows: [{ title: 'Choice', id: '.choice' }] }] } }
])
assert.equal(basic[0].name, 'quick_reply')
assert.deepEqual(JSON.parse(basic[0].buttonParamsJson), { display_text: 'Menu', id: '.menu' })
assert.equal(JSON.parse(basic[1].buttonParamsJson).url, 'https://example.org')
assert.equal(JSON.parse(basic[2].buttonParamsJson).sections[0].rows[0].header, '')

const sends = []
const relays = []
const sock = {
  user: { id: '100:1@s.whatsapp.net' }, waUploadToServer: async () => ({}),
  sendMessage: async (...args) => { sends.push(args); return { plain: true } },
  relayMessage: async (...args) => { relays.push(args); return { relayed: true } }
}
installButtonCompatibility(sock)
const chat = '123@s.whatsapp.net'
const result = await sock.sendMessage(chat, {
  text: 'Legacy buttons', footer: 'Footer', templateButtons: [
    { quickReplyButton: { displayText: 'Run', id: '.run' } },
    { urlButton: { displayText: 'Visit', url: 'https://example.org' } }
  ], mentions: ['123@s.whatsapp.net']
}, { quoted: { key: { id: 'quoted', remoteJid: chat }, message: { conversation: 'quote' } } })
assert.equal(sends.length, 0)
assert.equal(relays.length, 1)
let im = relays.at(-1)[1].viewOnceMessage.message.interactiveMessage
assert.deepEqual(im.nativeFlowMessage.buttons.map(b => b.name), ['quick_reply', 'cta_url'])
assert.equal(im.body.text, 'Legacy buttons')
assert.equal(im.footer.text, 'Footer')
assert.deepEqual(im.contextInfo.mentionedJid, ['123@s.whatsapp.net'])
assert.equal(relays.at(-1)[2].quoted.key.id, 'quoted')

await sock.sendMessage(chat, { caption: 'Inline', interactiveButtons: [{ name: 'quick_reply', buttonParamsJson: { id: '.inline', display_text: 'Inline' } }] })
im = relays.at(-1)[1].viewOnceMessage.message.interactiveMessage
assert.equal(JSON.parse(im.nativeFlowMessage.buttons[0].buttonParamsJson).id, '.inline')

await sock.sendMessage(chat, { text: 'List', sections: [{ title: 'Group', rows: [{ title: 'Row', rowId: '.row', description: 'D' }] }] })
const rowParams = JSON.parse(relays.at(-1)[1].viewOnceMessage.message.interactiveMessage.nativeFlowMessage.buttons[0].buttonParamsJson)
assert.equal(rowParams.sections[0].rows[0].header, '')
assert.equal(rowParams.sections[0].rows[0].id, '.row')

await sock.sendMessage(chat, { interactiveMessage: { title: 'Fork', buttons: [{ name: 'quick_reply', buttonParamsJson: '{"id":".fork"}' }] } })
assert.equal(relays.at(-1)[1].viewOnceMessage.message.interactiveMessage.body.text, 'Fork')

const native = { interactiveMessage: { nativeFlowMessage: { buttons: [{ quickReplyButton: { displayText: 'Raw', id: '.raw' } }] } } }
await sock.relayMessage(chat, native)
assert.equal(native.interactiveMessage.nativeFlowMessage.buttons[0].name, 'quick_reply')
assert.ok(relays.at(-1)[2].additionalNodes.some(n => n.tag === 'biz'))

const carousel = { interactiveMessage: { carouselMessage: { cards: [{ nativeFlowMessage: { buttons: [{ buttonId: '.card', buttonText: { displayText: 'Card' } }] } }] } } }
await sock.relayMessage(chat, carousel)
assert.equal(carousel.interactiveMessage.carouselMessage.cards[0].nativeFlowMessage.buttons[0].name, 'quick_reply')
assert.ok(relays.at(-1)[2].additionalNodes.some(n => n.tag === 'biz'))

assert.deepEqual(await sock.sendMessage(chat, { text: 'ordinary' }), { plain: true })
assert.equal(sends.length, 1)
assert.equal(relays.length, 6)

assert.equal(buttonReplyId({ interactiveResponseMessage: { nativeFlowResponseMessage: { paramsJson: '{"id":".tap"}' } } }), '.tap')
assert.equal(buttonReplyId({ interactiveResponseMessage: { nativeFlowResponseMessage: { paramsJson: { rowId: '.row' } } } }), '.row')
assert.equal(buttonReplyId({ buttonsResponseMessage: { selectedButtonId: '.old' } }), '.old')
assert.equal(buttonReplyId({ ephemeralMessage: { message: { listResponseMessage: { singleSelectReply: { selectedRowId: '.wrapped' } } } } }), '.wrapped')
assert.equal(buttonReplyId({ interactiveResponseMessage: { nativeFlowResponseMessage: { paramsJson: '{' } } }), '')
assert.equal(buttonReplyId({ interactiveResponseBody: { nativeFlowInterfaceResponseBody: { selectedButtonId: '.direct' } } }), '.direct')
const nestedButtonReply = {
  viewOnceMessageV2: {
    message: {
      ephemeralMessage: {
        message: {
          interactiveResponseMessage: {
            nativeFlowResponseMessage: { paramsJson: '{"id":".nested"}' }
          }
        }
      }
    }
  }
}
assert.equal(buttonReplyId(nestedButtonReply), '.nested')
console.log('OK socket send/relay integration and button response parsing')
