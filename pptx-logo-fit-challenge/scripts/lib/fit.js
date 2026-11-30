'use strict'

/**
 * Pure "contain" geometry in EMU (integers).
 *
 * The image is scaled uniformly so it fits inside the frame, then centred.
 * Rounding: each output dimension is rounded to the nearest EMU, so every
 * dimension is within 0.5 EMU of the exact value, and centring is within 1 EMU.
 *
 * @param {{x:number,y:number,cx:number,cy:number}} frame  frame in EMU
 * @param {{width:number,height:number}} image             image size in px
 * @returns {{x:number,y:number,cx:number,cy:number}}      picture box in EMU
 */
function computeContain(frame, image) {
  assertPositive('frame.cx', frame.cx)
  assertPositive('frame.cy', frame.cy)
  assertPositive('image.width', image.width)
  assertPositive('image.height', image.height)
  assertInteger('frame.x', frame.x)
  assertInteger('frame.y', frame.y)

  const scale = Math.min(frame.cx / image.width, frame.cy / image.height)
  const cx = clampToFrame(Math.round(image.width * scale), frame.cx)
  const cy = clampToFrame(Math.round(image.height * scale), frame.cy)

  return {
    x: frame.x + Math.round((frame.cx - cx) / 2),
    y: frame.y + Math.round((frame.cy - cy) / 2),
    cx,
    cy
  }
}

function clampToFrame(value, max) {
  if (value < 1) {
    throw new Error('La imagen es tan extrema que su tamaño final en EMU sería 0')
  }
  return Math.min(value, max)
}

function assertPositive(name, value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error(`Valor inválido para ${name}: ${value}`)
  }
}

function assertInteger(name, value) {
  if (!Number.isInteger(value)) {
    throw new Error(`Se esperaba un entero EMU para ${name}: ${value}`)
  }
}

module.exports = { computeContain }
