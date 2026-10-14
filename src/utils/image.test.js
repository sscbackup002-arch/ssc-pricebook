import assert from 'node:assert/strict'
import test from 'node:test'
import { fitRect, trimBox } from './image.js'

function rgbaImage(width, height, color = [255, 255, 255]) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    const offset = pixel * 4
    data[offset] = color[0]
    data[offset + 1] = color[1]
    data[offset + 2] = color[2]
    data[offset + 3] = 255
  }
  return { width, height, data }
}

function fillRect(image, x, y, width, height, color) {
  for (let row = y; row < y + height; row += 1) {
    for (let column = x; column < x + width; column += 1) {
      const offset = (row * image.width + column) * 4
      image.data[offset] = color[0]
      image.data[offset + 1] = color[1]
      image.data[offset + 2] = color[2]
    }
  }
}

test('fitRect uses 94% of the frame and centers a portrait object', () => {
  assert.deepEqual(fitRect({ x: 0, y: 0, width: 300, height: 600 }, 1000), {
    x: 265,
    y: 30,
    width: 470,
    height: 940
  })
})

test('trimBox finds the primary object, expands it by 3%, and ignores isolated noise', () => {
  const image = rgbaImage(100, 100)
  fillRect(image, 30, 20, 40, 60, [190, 35, 35])
  fillRect(image, 3, 4, 1, 1, [0, 0, 0])

  const box = trimBox(image)

  assert.equal(box.trimmed, true)
  assert.ok(Math.abs(box.x - 28.8) < 0.01)
  assert.ok(Math.abs(box.y - 18.2) < 0.01)
  assert.ok(Math.abs(box.width - 42.4) < 0.01)
  assert.ok(Math.abs(box.height - 63.6) < 0.01)
})

test('trimBox treats a full-frame image as untrimmable', () => {
  const image = rgbaImage(20, 20, [70, 110, 150])
  assert.deepEqual(trimBox(image), { x: 0, y: 0, width: 20, height: 20, trimmed: false, reason: 'no-content' })
})

test('trimBox falls back when the detected content occupies under 10% of the image', () => {
  const image = rgbaImage(100, 100)
  fillRect(image, 45, 45, 20, 20, [0, 0, 0])
  assert.deepEqual(trimBox(image), { x: 0, y: 0, width: 100, height: 100, trimmed: false, reason: 'too-small' })
})

test('trimBox falls back when detected content leaves too little border to trim', () => {
  const image = rgbaImage(100, 100)
  fillRect(image, 2, 2, 96, 96, [0, 0, 0])
  assert.deepEqual(trimBox(image), { x: 0, y: 0, width: 100, height: 100, trimmed: false, reason: 'already-full' })
})

test('trimBox resists warm textured backgrounds and faint drop shadows', () => {
  const image = rgbaImage(120, 100)
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const offset = (y * image.width + x) * 4
      image.data[offset] = 150 + ((x * 3 + y * 5) % 35)
      image.data[offset + 1] = 105 + ((x * 7 + y * 2) % 30)
      image.data[offset + 2] = 62 + ((x * 5 + y * 3) % 24)
    }
  }
  fillRect(image, 27, 20, 1, 60, [140, 95, 60])
  fillRect(image, 28, 23, 1, 54, [132, 88, 54])
  fillRect(image, 29, 25, 62, 50, [30, 55, 185])

  const box = trimBox(image)

  assert.equal(box.trimmed, true)
  assert.ok(box.x > 25 && box.x < 29)
  assert.ok(box.y > 22 && box.y < 25)
  assert.ok(box.width < 70)
  assert.ok(box.height < 57)
})
