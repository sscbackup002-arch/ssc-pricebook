import test from 'node:test'
import assert from 'node:assert/strict'
import QRCode from 'qrcode'
import jsQR from 'jsqr'
import { crc16CcittFalse, getPromptPayAccounts, promptPayPayload, resolvePromptPayAccount } from './promptPay.js'

test('reads the legacy single PromptPay id as one account', () => {
  const accounts = getPromptPayAccounts({ promptPayId: '081-234-5678' })
  assert.equal(accounts.length, 1)
  assert.equal(accounts[0].promptPayId, '0812345678')
})

test('keeps bank transfer details alongside the PromptPay destination', () => {
  const [account] = getPromptPayAccounts({
    promptPayAccounts: [{
      id: 'bank-1',
      label: 'บัญชีร้าน',
      bankName: 'ธนาคารตัวอย่าง',
      bankAccountNumber: '123-4-56789-0',
      promptPayId: '0812345678'
    }]
  })

  assert.equal(account.bankName, 'ธนาคารตัวอย่าง')
  assert.equal(account.bankAccountNumber, '123-4-56789-0')
  assert.equal(account.promptPayId, '0812345678')
})

test('resolves the selected, default, then first valid account and skips invalid ones', () => {
  const shop = {
    promptPayAccounts: [
      { id: 'a', label: 'A', promptPayId: '123' },
      { id: 'b', label: 'B', promptPayId: '0811111111' },
      { id: 'c', label: 'C', promptPayId: '1234567890123' }
    ],
    promptPayDefaultId: 'c'
  }
  assert.equal(getPromptPayAccounts(shop).length, 2)
  assert.equal(resolvePromptPayAccount(shop, 'b').id, 'b')
  assert.equal(resolvePromptPayAccount(shop).id, 'c')
  assert.equal(resolvePromptPayAccount({ ...shop, promptPayDefaultId: 'a' }).id, 'b')
  assert.equal(resolvePromptPayAccount({}), null)
})

test('CRC16/CCITT-FALSE matches the reference vector', () => {
  assert.equal(crc16CcittFalse('123456789'), '29B1')
})

test('creates an amount PromptPay payload for a mobile number', () => {
  assert.equal(
    promptPayPayload('0812345678', 1380),
    '00020101021229370016A00000067701011101130066812345678530376454071380.005802TH63041F65'
  )
})

test('creates an open amount PromptPay payload for a mobile number', () => {
  assert.equal(
    promptPayPayload('0812345678'),
    '00020101021129370016A0000006770101110113006681234567853037645802TH6304823E'
  )
})

test('creates an amount PromptPay payload for a tax identifier', () => {
  assert.equal(
    promptPayPayload('1234567890123', 100.5),
    '00020101021229370016A0000006770101110213123456789012353037645406100.505802TH6304FF05'
  )
})

test('QR round trip decodes to the original PromptPay payload', () => {
  const payload = promptPayPayload('0812345678', 1380)
  const qr = QRCode.create(payload, { errorCorrectionLevel: 'M' })
  const quietZone = 4
  const scale = 4
  const modules = qr.modules.size
  const width = (modules + quietZone * 2) * scale
  const pixels = new Uint8ClampedArray(width * width * 4)

  for (let y = 0; y < width; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const moduleX = Math.floor(x / scale) - quietZone
      const moduleY = Math.floor(y / scale) - quietZone
      const isDark = moduleX >= 0 && moduleX < modules && moduleY >= 0 && moduleY < modules
        ? qr.modules.get(moduleX, moduleY)
        : false
      const offset = (y * width + x) * 4
      const color = isDark ? 0 : 255
      pixels[offset] = color
      pixels[offset + 1] = color
      pixels[offset + 2] = color
      pixels[offset + 3] = 255
    }
  }

  assert.equal(jsQR(pixels, width, width)?.data, payload)
})
