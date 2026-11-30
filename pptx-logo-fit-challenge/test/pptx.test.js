'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')
const JSZip = require('jszip')
const { DOMParser, XMLSerializer } = require('@xmldom/xmldom')
const { buildBrandedPptx } = require('../scripts/lib/pptx-logo')
const { createSolidPng } = require('../scripts/pngUtils')

const ROOT = path.join(__dirname, '..')
const TEMPLATE = fs.readFileSync(path.join(ROOT, 'assets', 'template', 'test_pptx_file.pptx'))
const LOGOS = {
  square: fs.readFileSync(path.join(ROOT, 'assets', 'logos', 'square.png')),
  h_rectangle: fs.readFileSync(path.join(ROOT, 'assets', 'logos', 'h_rectangle.png')),
  v_rectangle: fs.readFileSync(path.join(ROOT, 'assets', 'logos', 'v_rectangle.png'))
}
const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const NS_P = 'http://schemas.openxmlformats.org/presentationml/2006/main'
const SLIDE1 = 'ppt/slides/slide1.xml'
const MARKER = '{d.unifiedLogo:imageFit(contain)}'
const FRAME = { x: 4952578, y: 1309265, cx: 2286844, cy: 1143160 }

async function readPicBox(buffer) {
  const zip = await JSZip.loadAsync(buffer)
  const doc = new DOMParser().parseFromString(await zip.file(SLIDE1).async('string'), 'text/xml')
  const pic = [...doc.getElementsByTagNameNS(NS_P, 'pic')].find((p) =>
    p.getElementsByTagNameNS(NS_P, 'cNvPr')[0].getAttribute('descr').includes('unifiedLogo'))
  const xfrm = pic.getElementsByTagNameNS(NS_A, 'xfrm')[0]
  const off = xfrm.getElementsByTagNameNS(NS_A, 'off')[0]
  const ext = xfrm.getElementsByTagNameNS(NS_A, 'ext')[0]
  return {
    x: +off.getAttribute('x'), y: +off.getAttribute('y'),
    cx: +ext.getAttribute('cx'), cy: +ext.getAttribute('cy')
  }
}

/** Derives a modified template by replacing exact known strings of slide1 (test fixtures only). */
async function mutateTemplate(mutator) {
  const zip = await JSZip.loadAsync(TEMPLATE)
  zip.file(SLIDE1, mutator(await zip.file(SLIDE1).async('string')))
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
}

// --- 1-3: los tres escenarios reales --------------------------------------

for (const [name, logo, expectRatio] of [
  ['square', LOGOS.square, 1],
  ['h_rectangle', LOGOS.h_rectangle, 210 / 120],
  ['v_rectangle', LOGOS.v_rectangle, 85 / 120]
]) {
  test(`escenario ${name}: sin deformación, centrado y dentro del marco`, async () => {
    const { buffer, report } = await buildBrandedPptx({ templateBuffer: TEMPLATE, logoBuffer: logo })
    const box = await readPicBox(buffer)

    // Proporción final frente a la original, con tolerancia derivada del redondeo EMU.
    const ratio = box.cx / box.cy
    const tol = 0.5 / box.cx + 0.5 / box.cy + 1e-12
    assert.ok(Math.abs(ratio - expectRatio) / expectRatio <= tol, `ratio ${ratio} vs ${expectRatio}`)

    // Límites del marco y centrado.
    assert.ok(box.x >= FRAME.x && box.x + box.cx <= FRAME.x + FRAME.cx)
    assert.ok(box.y >= FRAME.y && box.y + box.cy <= FRAME.y + FRAME.cy)
    const left = box.x - FRAME.x
    const right = FRAME.x + FRAME.cx - (box.x + box.cx)
    assert.ok(Math.abs(left - right) <= 1, `centrado horizontal: ${left - right} EMU`)
    assert.deepEqual({ x: box.x, y: box.y, cx: box.cx, cy: box.cy }, report.fit)
  })
}

// --- Estructura del paquete --------------------------------------------------

test('solo cambian <a:off> y <a:ext> del logo; el resto del XML es idéntico', async () => {
  const { buffer } = await buildBrandedPptx({ templateBuffer: TEMPLATE, logoBuffer: LOGOS.v_rectangle })
  const outZip = await JSZip.loadAsync(buffer)
  const inZip = await JSZip.loadAsync(TEMPLATE)
  const parser = () => new DOMParser()

  const before = parser().parseFromString(await inZip.file(SLIDE1).async('string'), 'text/xml')
  const after = parser().parseFromString(await outZip.file(SLIDE1).async('string'), 'text/xml')
  // Revertimos en la salida la caja a la del marco y comparamos la serialización canónica.
  const pic = [...after.getElementsByTagNameNS(NS_P, 'pic')].find((p) =>
    p.getElementsByTagNameNS(NS_P, 'cNvPr')[0].getAttribute('descr').includes('unifiedLogo'))
  const xfrm = pic.getElementsByTagNameNS(NS_A, 'xfrm')[0]
  xfrm.getElementsByTagNameNS(NS_A, 'off')[0].setAttribute('x', String(FRAME.x))
  xfrm.getElementsByTagNameNS(NS_A, 'off')[0].setAttribute('y', String(FRAME.y))
  xfrm.getElementsByTagNameNS(NS_A, 'ext')[0].setAttribute('cx', String(FRAME.cx))
  xfrm.getElementsByTagNameNS(NS_A, 'ext')[0].setAttribute('cy', String(FRAME.cy))
  const ser = new XMLSerializer()
  assert.equal(ser.serializeToString(after), ser.serializeToString(before))

  // El marcador de Carbone sigue intacto.
  assert.ok(ser.serializeToString(after).includes(`descr="${MARKER}"`))
})

test('byte a byte: revirtiendo off/ext en el texto de salida se obtiene el slide original', async () => {
  const logo = LOGOS.v_rectangle
  const { buffer, report } = await buildBrandedPptx({ templateBuffer: TEMPLATE, logoBuffer: logo })
  const original = (await (await JSZip.loadAsync(TEMPLATE)).file(SLIDE1).async('string'))
  const produced = (await (await JSZip.loadAsync(buffer)).file(SLIDE1).async('string'))
  const { fit } = report
  const restored = produced
    .replace(`<a:off x="${fit.x}" y="${fit.y}"/><a:ext cx="${fit.cx}" cy="${fit.cy}"/>`,
      `<a:off x="${FRAME.x}" y="${FRAME.y}"/><a:ext cx="${FRAME.cx}" cy="${FRAME.cy}"/>`)
  assert.notEqual(restored, produced, 'la sustitución debe encontrar el xfrm del logo')
  assert.equal(restored, original)
})

test('el orden de las entradas del ZIP se conserva', async () => {
  const { buffer } = await buildBrandedPptx({ templateBuffer: TEMPLATE, logoBuffer: LOGOS.square })
  const inOrder = Object.keys((await JSZip.loadAsync(TEMPLATE)).files)
  const outOrder = Object.keys((await JSZip.loadAsync(buffer)).files)
  assert.deepEqual(outOrder, inOrder)
})

test('las demás partes del ZIP son byte a byte idénticas (excepto slide1 y su imagen)', async () => {
  const { buffer, report } = await buildBrandedPptx({ templateBuffer: TEMPLATE, logoBuffer: LOGOS.square })
  const inZip = await JSZip.loadAsync(TEMPLATE)
  const outZip = await JSZip.loadAsync(buffer)
  const names = (z) => Object.keys(z.files).filter((n) => !z.files[n].dir).sort()
  assert.deepEqual(names(outZip), names(inZip), 'mismas partes')
  const changed = []
  for (const name of names(inZip)) {
    const a = await inZip.file(name).async('nodebuffer')
    const b = await outZip.file(name).async('nodebuffer')
    if (!a.equals(b)) changed.push(name)
  }
  assert.deepEqual(changed.sort(), [SLIDE1, report.mediaPath].sort())
})

test('ejecución repetida desde la plantilla produce el mismo contenido', async () => {
  const first = await buildBrandedPptx({ templateBuffer: TEMPLATE, logoBuffer: LOGOS.v_rectangle })
  const second = await buildBrandedPptx({ templateBuffer: TEMPLATE, logoBuffer: LOGOS.v_rectangle })
  assert.deepEqual(first.report, second.report)
  const a = await JSZip.loadAsync(first.buffer)
  const b = await JSZip.loadAsync(second.buffer)
  assert.equal(await a.file(SLIDE1).async('string'), await b.file(SLIDE1).async('string'))
})

// --- 4-9: casos de error -----------------------------------------------------

test('imagen con proporción extrema (10000x1) se encaja sin salir del marco', async () => {
  const logo = createSolidPng({ width: 10000, height: 1, r: 0, g: 0, b: 0 })
  const { buffer } = await buildBrandedPptx({ templateBuffer: TEMPLATE, logoBuffer: logo })
  const box = await readPicBox(buffer)
  assert.equal(box.cx, FRAME.cx)
  assert.ok(box.cy >= 1 && box.cy <= FRAME.cy)
})

test('imagen inválida no escribe nada: error claro', async () => {
  await assert.rejects(
    buildBrandedPptx({ templateBuffer: TEMPLATE, logoBuffer: Buffer.from('no soy una imagen en absoluto') }),
    /no es un PNG|demasiado pequeño/
  )
})

test('plantilla sin el logo marcado', async () => {
  const tpl = await mutateTemplate((xml) => xml.replace(MARKER, 'otro texto'))
  await assert.rejects(buildBrandedPptx({ templateBuffer: tpl, logoBuffer: LOGOS.square }), /No hay ningún <p:pic>/)
})

test('relación de imagen inexistente', async () => {
  const tpl = await mutateTemplate((xml) => xml.replace('r:embed="rId3"', 'r:embed="rId99"'))
  await assert.rejects(buildBrandedPptx({ templateBuffer: tpl, logoBuffer: LOGOS.square }), /rId99 no existe/)
})

test('marco sin dimensiones válidas (cx = 0) falla antes de escribir', async () => {
  const tpl = await mutateTemplate((xml) => xml.replace('cx="2286844"', 'cx="0"'))
  await assert.rejects(buildBrandedPptx({ templateBuffer: tpl, logoBuffer: LOGOS.square }), /frame\.cx/)
})

test('imagen compartida con otra parte del paquete se rechaza', async () => {
  const tpl = await mutateTemplate((xml) => xml)
  const zip = await JSZip.loadAsync(tpl)
  // Otra relación (en el layout) apunta a la misma imagen.
  const layoutRels = 'ppt/slideLayouts/_rels/slideLayout1.xml.rels'
  const rels = await zip.file(layoutRels).async('string')
  zip.file(layoutRels, rels.replace('</Relationships>',
    '<Relationship Id="rId77" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image1.png"/></Relationships>'))
  const shared = await zip.generateAsync({ type: 'nodebuffer' })
  await assert.rejects(buildBrandedPptx({ templateBuffer: shared, logoBuffer: LOGOS.square }), /referenciada 2 veces/)
})

test('marco rotado se rechaza', async () => {
  const tpl = await mutateTemplate((xml) => xml.replace('<a:xfrm><a:off x="4952578"', '<a:xfrm rot="5400000"><a:off x="4952578"'))
  await assert.rejects(buildBrandedPptx({ templateBuffer: tpl, logoBuffer: LOGOS.square }), /rotado/)
})

test('plantilla que no es ZIP', async () => {
  await assert.rejects(buildBrandedPptx({ templateBuffer: Buffer.from('nope'), logoBuffer: LOGOS.square }), /no es un archivo PPTX/)
})
