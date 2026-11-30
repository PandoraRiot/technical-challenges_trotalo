'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { computeContain } = require('../scripts/lib/fit')

// Real frame of assets/template/test_pptx_file.pptx (slide1 <a:xfrm>), in EMU.
const FRAME = { x: 4952578, y: 1309265, cx: 2286844, cy: 1143160 }

/**
 * Tolerance derived from rounding, not a magic number.
 * Each output dimension is rounded to the nearest EMU (error <= 0.5), so the
 * relative error of the ratio cx/cy is bounded by 0.5/cx + 0.5/cy (first order).
 */
function ratioTolerance(fit) {
  return 0.5 / fit.cx + 0.5 / fit.cy + 1e-12
}

function assertInsideFrame(fit, frame = FRAME) {
  assert.ok(fit.x >= frame.x, 'left edge inside frame')
  assert.ok(fit.y >= frame.y, 'top edge inside frame')
  assert.ok(fit.x + fit.cx <= frame.x + frame.cx, 'right edge inside frame')
  assert.ok(fit.y + fit.cy <= frame.y + frame.cy, 'bottom edge inside frame')
}

function assertCentered(fit, frame = FRAME) {
  const left = fit.x - frame.x
  const right = frame.x + frame.cx - (fit.x + fit.cx)
  const top = fit.y - frame.y
  const bottom = frame.y + frame.cy - (fit.y + fit.cy)
  assert.ok(Math.abs(left - right) <= 1, `horizontal centring off by ${left - right} EMU`)
  assert.ok(Math.abs(top - bottom) <= 1, `vertical centring off by ${top - bottom} EMU`)
}

const CASES = [
  { name: 'square (1:1) en marco 2:1', image: { width: 120, height: 120 }, expect: { cx: 1143160, cy: 1143160 } },
  { name: 'horizontal (1.75) en marco 2:1', image: { width: 210, height: 120 }, expect: { cx: 2000530, cy: 1143160 } },
  { name: 'vertical (0.708) en marco 2:1', image: { width: 85, height: 120 }, expect: { cx: 809738, cy: 1143160 } },
  { name: 'extremo ancho 10000x1', image: { width: 10000, height: 1 }, expect: null },
  { name: 'extremo alto 1x10000', image: { width: 1, height: 10000 }, expect: null }
]

for (const c of CASES) {
  test(`contain conserva la proporción: ${c.name}`, () => {
    const fit = computeContain(FRAME, c.image)
    const imageRatio = c.image.width / c.image.height
    const boxRatio = fit.cx / fit.cy
    const rel = Math.abs(boxRatio - imageRatio) / imageRatio
    assert.ok(rel <= ratioTolerance(fit), `ratio error ${rel} > ${ratioTolerance(fit)}`)
    assertInsideFrame(fit)
    assertCentered(fit)
    if (c.expect) {
      assert.equal(fit.cx, c.expect.cx)
      assert.equal(fit.cy, c.expect.cy)
    }
  })
}

test('el resultado es siempre entero (EMU) y dentro de 0.5 EMU del valor exacto', () => {
  for (const image of [{ width: 37, height: 91 }, { width: 333, height: 7 }, { width: 1000, height: 999 }]) {
    const fit = computeContain(FRAME, image)
    for (const v of Object.values(fit)) assert.ok(Number.isInteger(v))
    const scale = Math.min(FRAME.cx / image.width, FRAME.cy / image.height)
    assert.ok(Math.abs(fit.cx - image.width * scale) <= 0.5)
    assert.ok(Math.abs(fit.cy - image.height * scale) <= 0.5)
  }
})

test('rechaza marco o imagen con dimensiones no válidas', () => {
  assert.throws(() => computeContain({ ...FRAME, cx: 0 }, { width: 10, height: 10 }), /frame\.cx/)
  assert.throws(() => computeContain(FRAME, { width: 0, height: 10 }), /image\.width/)
  assert.throws(() => computeContain({ ...FRAME, x: 1.5 }, { width: 10, height: 10 }), /entero EMU/)
})

test('rechaza una imagen tan extrema que su tamaño en EMU sería 0', () => {
  assert.throws(() => computeContain(FRAME, { width: 1, height: 5_000_000_000 }), /tamaño final en EMU/)
})
