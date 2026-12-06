import { deflateSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'

function crc32(buffer) {
  let crc = ~0
  for (let index = 0; index < buffer.length; index += 1) {
    crc ^= buffer[index]
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1))
    }
  }
  return ~crc >>> 0
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const name = Buffer.from(type)
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])))
  return Buffer.concat([length, name, data, crc])
}

function insideRoundRect(x, y, rect) {
  const localX = x - rect.x
  const localY = y - rect.y
  if (localX < 0 || localY < 0 || localX >= rect.w || localY >= rect.h) return false
  const radius = rect.r
  const nearestX = localX < radius ? radius : localX > rect.w - radius ? rect.w - radius : localX
  const nearestY = localY < radius ? radius : localY > rect.h - radius ? rect.h - radius : localY
  const dx = localX - nearestX
  const dy = localY - nearestY
  return dx * dx + dy * dy <= radius * radius
}

function png(size) {
  const margin = Math.round(size * 0.16)
  const card = {
    x: margin,
    y: Math.round(size * 0.14),
    w: size - margin * 2,
    h: Math.round(size * 0.72),
    r: Math.round(size * 0.04),
  }
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 4 + 1)
    raw[row] = 0
    for (let x = 0; x < size; x += 1) {
      let color = [28, 25, 21, 255]
      if (insideRoundRect(x, y, card)) {
        const strip = x < card.x + Math.round(card.w * 0.16)
        const line = y > card.y + card.h * 0.38 && y < card.y + card.h * 0.46 && x > card.x + card.w * 0.28 && x < card.x + card.w * 0.82
        const lineTwo = y > card.y + card.h * 0.56 && y < card.y + card.h * 0.64 && x > card.x + card.w * 0.28 && x < card.x + card.w * 0.68
        color = strip || line || lineTwo ? [29, 107, 69, 255] : [255, 253, 248, 255]
      }
      const offset = row + 1 + x * 4
      raw[offset] = color[0]
      raw[offset + 1] = color[1]
      raw[offset + 2] = color[2]
      raw[offset + 3] = color[3]
    }
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  header[8] = 8
  header[9] = 6
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

writeFileSync(new URL('../public/icon-192.png', import.meta.url), png(192))
writeFileSync(new URL('../public/icon-512.png', import.meta.url), png(512))
