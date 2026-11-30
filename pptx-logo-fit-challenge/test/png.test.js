'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { createSolidPng } = require('../scripts/pngUtils')
const { readPngSize } = require('../scripts/lib/png')

test('lee ancho y alto de un PNG válido', () => {
  const png = createSolidPng({ width: 85, height: 120, r: 0, g: 0, b: 0 })
  assert.deepEqual(readPngSize(png), { width: 85, height: 120 })
})

test('rechaza un archivo que no es PNG (imagen inválida)', () => {
  const jpegLike = Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...Buffer.alloc(40, 1)])
  assert.throws(() => readPngSize(jpegLike), /no es un PNG/)
})

test('rechaza un PNG truncado (demasiado pequeño)', () => {
  assert.throws(() => readPngSize(Buffer.from([0x89, 0x50, 0x4e, 0x47])), /demasiado pequeño/)
})

test('rechaza un PNG cuyo IHDR tiene dimensiones 0', () => {
  const png = createSolidPng({ width: 10, height: 10, r: 0, g: 0, b: 0 })
  png.writeUInt32BE(0, 16) // ancho = 0
  assert.throws(() => readPngSize(png), /dimensiones no válidas/)
})

test('rechaza un PNG cuyo primer chunk no es IHDR', () => {
  const png = createSolidPng({ width: 10, height: 10, r: 0, g: 0, b: 0 })
  png.write('XXXX', 12, 'ascii')
  assert.throws(() => readPngSize(png), /IHDR/)
})
