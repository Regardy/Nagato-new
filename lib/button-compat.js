import { generateWAMessageFromContent, prepareWAMessageMedia, proto } from 'baileys'

export function normalizeButtons(buttons = []) {
  return buttons.map(b => {
    if (b.name) {
      const p = typeof b.buttonParamsJson === 'string' ? JSON.parse(b.buttonParamsJson) : { ...b.buttonParamsJson }
      if (b.name === 'single_select') {
        p.header ??= ''
        p.sections = (p.sections || []).map(s => ({ ...s, rows: (s.rows || []).map(r => ({ ...r, header: r.header || '', id: String(r.id ?? r.rowId ?? ''), title: r.title || '', description: r.description || '' })) }))
      }
      return { name: b.name, buttonParamsJson: JSON.stringify(p) }
    }
    const q = b.quickReplyButton
    const u = b.urlButton
    const c = b.callButton
    if (u) return { name: 'cta_url', buttonParamsJson: JSON.stringify({ display_text: u.displayText, url: u.url }) }
    if (c) return { name: 'cta_call', buttonParamsJson: JSON.stringify({ display_text: c.displayText, phone_number: c.phoneNumber }) }
    return { name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: q?.displayText || b.buttonText?.displayText || b.text || b.id || b.buttonId, id: String(q?.id ?? b.buttonId ?? b.id ?? '') }) }
  })
}

export function buttonReplyId(message, depth = 0) {
  if (!message || depth > 12) return ''
  for (const key of ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'documentWithCaptionMessage', 'editedMessage', 'botInvokeMessage']) {
    if (message[key]?.message) return buttonReplyId(message[key].message, depth + 1)
  }
  const legacy = message.buttonsResponseMessage?.selectedButtonId ?? message.listResponseMessage?.singleSelectReply?.selectedRowId ?? message.templateButtonReplyMessage?.selectedId
  if (legacy != null) return String(legacy)
  const response = message.interactiveResponseMessage || message.interactiveResponse || message.interactiveResponseBody || message
  const nf = response.nativeFlowResponseMessage || response.nativeFlowInterfaceResponseMessage || response.nativeFlowInterfaceResponseBody
  if (!nf) return ''
  try {
    let p = nf.paramsJson ?? nf.selectedButtonId ?? nf.id ?? nf.rowId ?? nf.row_id
    for (let i = 0; i < 2 && typeof p === 'string' && /^[\s]*[\[{\"]/.test(p); i++) {
      try { p = JSON.parse(p) } catch { return '' }
    }
    const id = typeof p === 'string' ? p : p?.id ?? p?.rowId ?? p?.row_id ?? p?.selectedId ?? p?.selected_id
    return id == null ? '' : String(id)
  } catch { return '' }
}

const interactiveNodes = () => [{ tag: 'biz', attrs: {}, content: [{ tag: 'interactive', attrs: { type: 'native_flow', v: '1' }, content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }] }] }]

export function installButtonCompatibility(sock) {
  const send = sock.sendMessage.bind(sock)
  const relay = sock.relayMessage.bind(sock)
  sock.relayMessage = (jid, message, options = {}) => {
    const im = message?.interactiveMessage || message?.viewOnceMessage?.message?.interactiveMessage || message?.viewOnceMessageV2?.message?.interactiveMessage
    if (!im) return relay(jid, message, options)
    const normalize = item => {
      if (item.nativeFlowMessage?.buttons) item.nativeFlowMessage.buttons = normalizeButtons(item.nativeFlowMessage.buttons)
      for (const card of item.carouselMessage?.cards || []) normalize(card)
    }
    normalize(im)
    const nodes = options.additionalNodes || []
    return relay(jid, message, { ...options, additionalNodes: nodes.some(n => n.tag === 'biz') ? nodes : [...nodes, ...interactiveNodes()] })
  }
  sock.sendMessage = async (jid, content, options = {}) => {
    const inline = content?.interactiveMessage
    if (inline?.carouselMessage) {
      const msg = generateWAMessageFromContent(jid, { viewOnceMessage: { message: { messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 }, interactiveMessage: inline } } }, { ...options, userJid: sock.user?.id })
      await sock.relayMessage(jid, msg.message, { ...options, messageId: msg.key.id })
      return msg
    }
    if (inline?.nativeFlowMessage) {
      inline.nativeFlowMessage.buttons = normalizeButtons(inline.nativeFlowMessage.buttons || [])
      const msg = generateWAMessageFromContent(jid, { viewOnceMessage: { message: { messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 }, interactiveMessage: inline } } }, { ...options, userJid: sock.user?.id })
      await sock.relayMessage(jid, msg.message, { ...options, messageId: msg.key.id })
      return msg
    }
    let buttons = inline?.buttons || content?.interactiveButtons || content?.templateButtons || content?.buttons || content?.nativeFlow
    if (!buttons?.length && content?.sections) buttons = [{ name: 'single_select', buttonParamsJson: { title: content.buttonText || 'Pilih', sections: content.sections } }]
    if (!buttons?.length) return send(jid, content, options)
    const src = inline || content
    const header = { title: typeof src.header === 'string' ? src.header : src.header?.title || '', hasMediaAttachment: false }
    for (const type of ['image', 'video', 'document']) {
      if (src[type]) {
        Object.assign(header, await prepareWAMessageMedia({ [type]: src[type], ...(src.mimetype ? { mimetype: src.mimetype } : {}), ...(src.fileName ? { fileName: src.fileName } : {}) }, { upload: sock.waUploadToServer }), { hasMediaAttachment: true })
        break
      }
    }
    const contextInfo = { ...content.contextInfo, ...src.contextInfo, ...(content.mentions ? { mentionedJid: content.mentions } : {}) }
    const interactiveMessage = proto.Message.InteractiveMessage.create({
      header, body: { text: src.text || src.caption || src.title || ' ' }, footer: { text: src.footer || '' }, contextInfo,
      nativeFlowMessage: { buttons: normalizeButtons(buttons), messageParamsJson: '' }
    })
    const msg = generateWAMessageFromContent(jid, { viewOnceMessage: { message: { messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 }, interactiveMessage } } }, { ...options, userJid: sock.user?.id })
    await sock.relayMessage(jid, msg.message, { ...options, messageId: msg.key.id })
    return msg
  }
  return sock
}
