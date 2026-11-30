'use strict'

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const MAX_DIMENSION = 0x7fffffff

/**
 * Reads width and height from a PNG buffer using only the IHDR chunk header.
 * Throws a descriptive Error for anything that is not a usable PNG.
 * Pixel data and CRCs are not validated (not needed for aspect-ratio math).
 */
function readPngSize(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 33) {
    throw new Error('Logo inválido: el archivo es demasiado pequeño para ser un PNG')
  }
  if (!buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error('Logo inválido: no es un PNG (firma incorrecta). Solo se admiten archivos PNG')
  }
  const ihdrLength = buffer.readUInt32BE(8)
  const ihdrType = buffer.subarray(12, 16).toString('ascii')
  if (ihdrType !== 'IHDR' || ihdrLength !== 13) {
    throw new Error('Logo inválido: el primer chunk del PNG no es un IHDR válido')
  }
  const width = buffer.readUInt32BE(16)
  const height = buffer.readUInt32BE(20)
  if (width < 1 || height < 1 || width > MAX_DIMENSION || height > MAX_DIMENSION) {
    throw new Error(`Logo inválido: dimensiones no válidas (${width}x${height})`)
  }
  return { width, height }
}

module.exports = { readPngSize }
