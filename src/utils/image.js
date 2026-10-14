const DEFAULT_MAX_DATA_URL_LENGTH = 220000 // ~220KB ต่อรูป เผื่อพื้นที่ให้เก็บได้หลายรูปต่อสินค้า
const MAX_SOURCE_DIMENSION = 2000
const OUTPUT_DIMENSION = 1000

export async function loadImageCanvas(source, maxDimension = MAX_SOURCE_DIMENSION) {
  const bitmapSource = source instanceof Blob
    ? source
    : await (await fetch(source)).blob()
  let bitmap
  let objectUrl

  try {
    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = await createImageBitmap(bitmapSource, { imageOrientation: 'from-image' })
      } catch {
        objectUrl = URL.createObjectURL(bitmapSource)
        bitmap = await new Promise((resolve, reject) => {
          const image = new Image()
          image.onload = () => resolve(image)
          image.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปได้ ลองเลือกไฟล์อื่น'))
          image.src = objectUrl
        })
      }
    } else {
      objectUrl = URL.createObjectURL(bitmapSource)
      bitmap = await new Promise((resolve, reject) => {
        const image = new Image()
        image.onload = () => resolve(image)
        image.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปได้ ลองเลือกไฟล์อื่น'))
        image.src = objectUrl
      })
    }

    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('อุปกรณ์นี้ไม่รองรับการจัดรูปภาพ')
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return canvas
  } finally {
    bitmap?.close?.()
    if (objectUrl) URL.revokeObjectURL(objectUrl)
  }
}

function median(values) {
  if (!values.length) return 0
  const sorted = values.sort((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

function fullImageBox(width, height, reason = 'no-content') {
  return { x: 0, y: 0, width, height, trimmed: false, reason }
}

export function trimBox({ width, height, data }, { padding = 0.03, minArea = 0.1, maxArea = 0.92 } = {}) {
  if (!width || !height || !data || data.length < width * height * 4) {
    throw new TypeError('trimBox requires width, height, and RGBA pixel data')
  }

  const edgeColors = [[], [], []]
  for (let x = 0; x < width; x += 1) {
    const top = x * 4
    const bottom = ((height - 1) * width + x) * 4
    for (let channel = 0; channel < 3; channel += 1) {
      edgeColors[channel].push(data[top + channel], data[bottom + channel])
    }
  }
  for (let y = 1; y < height - 1; y += 1) {
    const left = y * width * 4
    const right = (y * width + width - 1) * 4
    for (let channel = 0; channel < 3; channel += 1) {
      edgeColors[channel].push(data[left + channel], data[right + channel])
    }
  }
  const background = edgeColors.map((channel) => median(channel))
  const edgeDistances = []
  for (let x = 0; x < width; x += 1) {
    const offsets = [x * 4, ((height - 1) * width + x) * 4]
    for (const offset of offsets) {
      edgeDistances.push(Math.hypot(data[offset] - background[0], data[offset + 1] - background[1], data[offset + 2] - background[2]))
    }
  }
  for (let y = 1; y < height - 1; y += 1) {
    const offsets = [y * width * 4, (y * width + width - 1) * 4]
    for (const offset of offsets) {
      edgeDistances.push(Math.hypot(data[offset] - background[0], data[offset + 1] - background[1], data[offset + 2] - background[2]))
    }
  }
  const edgeMedian = median([...edgeDistances])
  const deviation = median(edgeDistances.map((distance) => Math.abs(distance - edgeMedian)))
  const threshold = Math.min(72, Math.max(24, edgeMedian + deviation * 6 + 22))

  const pixelCount = width * height
  const mask = new Uint8Array(pixelCount)
  for (let pixel = 0; pixel < pixelCount; pixel += 1) {
    const offset = pixel * 4
    mask[pixel] = Math.hypot(
      data[offset] - background[0],
      data[offset + 1] - background[1],
      data[offset + 2] - background[2]
    ) > threshold ? 1 : 0
  }

  const visited = new Uint8Array(pixelCount)
  const queue = new Int32Array(pixelCount)
  const minComponentArea = Math.max(4, Math.ceil(pixelCount * 0.0005))
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  for (let start = 0; start < pixelCount; start += 1) {
    if (!mask[start] || visited[start]) continue
    let head = 0
    let tail = 0
    queue[tail++] = start
    visited[start] = 1
    let componentMinX = width
    let componentMinY = height
    let componentMaxX = -1
    let componentMaxY = -1
    while (head < tail) {
      const pixel = queue[head++]
      const x = pixel % width
      const y = Math.floor(pixel / width)
      componentMinX = Math.min(componentMinX, x)
      componentMinY = Math.min(componentMinY, y)
      componentMaxX = Math.max(componentMaxX, x)
      componentMaxY = Math.max(componentMaxY, y)
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (!dx && !dy) continue
          const nextX = x + dx
          const nextY = y + dy
          if (nextX < 0 || nextX >= width || nextY < 0 || nextY >= height) continue
          const next = nextY * width + nextX
          if (mask[next] && !visited[next]) {
            visited[next] = 1
            queue[tail++] = next
          }
        }
      }
    }
    if (tail < minComponentArea) continue
    minX = Math.min(minX, componentMinX)
    minY = Math.min(minY, componentMinY)
    maxX = Math.max(maxX, componentMaxX)
    maxY = Math.max(maxY, componentMaxY)
  }

  if (maxX < minX || maxY < minY) return fullImageBox(width, height)
  const boxWidth = maxX - minX + 1
  const boxHeight = maxY - minY + 1
  const areaRatio = (boxWidth * boxHeight) / pixelCount
  if (areaRatio < minArea) return fullImageBox(width, height, 'too-small')
  if (areaRatio > maxArea) return fullImageBox(width, height, 'already-full')

  const expandX = boxWidth * padding
  const expandY = boxHeight * padding
  const x = Math.max(0, minX - expandX)
  const y = Math.max(0, minY - expandY)
  const right = Math.min(width, maxX + 1 + expandX)
  const bottom = Math.min(height, maxY + 1 + expandY)
  return {
    x,
    y,
    width: right - x,
    height: bottom - y,
    contentRect: { x: minX, y: minY, width: boxWidth, height: boxHeight },
    trimmed: true
  }
}

export function fitRect(sourceRect, frameSize = OUTPUT_DIMENSION, padding = 0.03) {
  if (!sourceRect?.width || !sourceRect?.height || frameSize <= 0) {
    throw new TypeError('fitRect requires a non-empty source rectangle and frame size')
  }
  const contentSize = frameSize * (1 - Math.min(0.49, Math.max(0, padding)) * 2)
  const scale = contentSize / Math.max(sourceRect.width, sourceRect.height)
  const width = sourceRect.width * scale
  const height = sourceRect.height * scale
  return {
    x: (frameSize - width) / 2,
    y: (frameSize - height) / 2,
    width,
    height
  }
}

function makeCrop(sourceRect, padding = 0.03) {
  return {
    mode: 'rect',
    sourceRect,
    destRect: fitRect(sourceRect, OUTPUT_DIMENSION, padding),
    padding
  }
}

export function containImageCrop(canvas, padding = 0.03) {
  return makeCrop({ x: 0, y: 0, width: canvas.width, height: canvas.height }, padding)
}

export function fullImageCrop(canvas, padding = 0) {
  const size = Math.min(canvas.width, canvas.height)
  const sourceRect = { x: (canvas.width - size) / 2, y: (canvas.height - size) / 2, width: size, height: size }
  return makeCrop(sourceRect, padding)
}

export function autoDetectImageCrop(canvas, padding = 0.03) {
  const sampleSize = 256
  const scale = Math.min(1, sampleSize / Math.max(canvas.width, canvas.height))
  const sample = document.createElement('canvas')
  sample.width = Math.max(1, Math.round(canvas.width * scale))
  sample.height = Math.max(1, Math.round(canvas.height * scale))
  const context = sample.getContext('2d', { willReadFrequently: true })
  if (!context) return containImageCrop(canvas, padding)
  context.drawImage(canvas, 0, 0, sample.width, sample.height)
  const box = trimBox(context.getImageData(0, 0, sample.width, sample.height))
  sample.width = 0
  sample.height = 0
  const sourceRect = {
    x: box.x / scale,
    y: box.y / scale,
    width: box.width / scale,
    height: box.height / scale
  }
  const contentRect = box.contentRect
    ? {
        x: box.contentRect.x / scale,
        y: box.contentRect.y / scale,
        width: box.contentRect.width / scale,
        height: box.contentRect.height / scale
      }
    : null
  return { ...makeCrop(sourceRect, padding), contentRect, trimmed: box.trimmed, reason: box.reason }
}

export function rotateImageCanvas(canvas, degrees) {
  const rotated = document.createElement('canvas')
  const swapSides = Math.abs(degrees % 180) === 90
  rotated.width = swapSides ? canvas.height : canvas.width
  rotated.height = swapSides ? canvas.width : canvas.height
  const context = rotated.getContext('2d')
  if (!context) throw new Error('อุปกรณ์นี้ไม่รองรับการจัดรูปภาพ')
  context.translate(rotated.width / 2, rotated.height / 2)
  context.rotate(degrees * Math.PI / 180)
  context.drawImage(canvas, -canvas.width / 2, -canvas.height / 2)
  return rotated
}

export function renderImageCrop(source, crop, dimension = OUTPUT_DIMENSION) {
  const output = document.createElement('canvas')
  output.width = dimension
  output.height = dimension
  const context = output.getContext('2d')
  if (!context) throw new Error('อุปกรณ์นี้ไม่รองรับการจัดรูปภาพ')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, dimension, dimension)

  if (crop.mode === 'rect') {
    const { sourceRect, destRect } = crop
    const scale = dimension / OUTPUT_DIMENSION
    context.drawImage(
      source,
      sourceRect.x, sourceRect.y, sourceRect.width, sourceRect.height,
      destRect.x * scale, destRect.y * scale, destRect.width * scale, destRect.height * scale
    )
    return output
  }

  if (crop.mode === 'fit') {
    const destination = fitRect({ x: 0, y: 0, width: source.width, height: source.height }, dimension, 0)
    context.drawImage(source, destination.x, destination.y, destination.width, destination.height)
    return output
  }

  const size = Math.max(1, Math.min(crop.size, source.width, source.height))
  const sx = Math.max(0, Math.min(source.width - size, crop.cx - size / 2))
  const sy = Math.max(0, Math.min(source.height - size, crop.cy - size / 2))
  context.drawImage(source, sx, sy, size, size, 0, 0, dimension, dimension)
  return output
}

export function canvasToProductDataUrl(canvas, maxBytes = DEFAULT_MAX_DATA_URL_LENGTH) {
  let quality = 0.88
  let dataUrl = canvas.toDataURL('image/jpeg', quality)
  while (dataUrl.length > maxBytes && quality > 0.3) {
    quality = Math.max(0.3, quality - 0.08)
    dataUrl = canvas.toDataURL('image/jpeg', quality)
  }
  if (dataUrl.length > maxBytes) throw new Error('ไฟล์รูปใหญ่เกินไป กรุณาเลือกรูปอื่นหรือถ่ายใหม่ให้เล็กลง')
  return dataUrl
}

export function imageDocumentSize(product) {
  const images = Array.isArray(product.images) && product.images.length
    ? product.images
    : product.image ? [product.image] : []
  return new TextEncoder().encode(JSON.stringify({ ...product, images, image: images[0] || null })).length
}

export async function compressImageFile(file, { maxDimension = OUTPUT_DIMENSION, startQuality = 0.75, maxBytes = DEFAULT_MAX_DATA_URL_LENGTH } = {}) {
  if (!file?.type?.startsWith('image/')) throw new Error('กรุณาเลือกไฟล์รูปภาพเท่านั้น')
  const source = await loadImageCanvas(file, maxDimension)
  const output = renderImageCrop(source, containImageCrop(source), maxDimension)
  let quality = startQuality
  let dataUrl = output.toDataURL('image/jpeg', quality)
  while (dataUrl.length > maxBytes && quality > 0.3) {
    quality = Math.max(0.3, quality - 0.1)
    dataUrl = output.toDataURL('image/jpeg', quality)
  }
  if (dataUrl.length > maxBytes) throw new Error('ไฟล์รูปใหญ่เกินไป กรุณาเลือกรูปอื่นหรือถ่ายใหม่ให้เล็กลง')
  return dataUrl
}
