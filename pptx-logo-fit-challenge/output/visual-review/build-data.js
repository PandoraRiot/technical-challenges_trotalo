'use strict'

// Genera data.json para el visor: lee cada PPTX (baseline y contain) y calcula
// las medidas desde el XML y los PNG, sin escribirlas a mano.
// Uso (desde la raíz del proyecto): node output/visual-review/build-data.js
const fs = require('fs')
const path = require('path')
const JSZip = require('jszip')
const { DOMParser } = require('@xmldom/xmldom')

const ROOT = path.join(__dirname, '..', '..')
const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const NS_P = 'http://schemas.openxmlformats.org/presentationml/2006/main'
const SCENARIOS = [
  { key: 'square', logo: 'square.png' },
  { key: 'horizontal', logo: 'h_rectangle.png', file: 'h_rectangle' },
  { key: 'vertical', logo: 'v_rectangle.png', file: 'v_rectangle' }
]

function pngSize(buf) {
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
}

function logoPic(slideXml) {
  const doc = new DOMParser().parseFromString(slideXml, 'text/xml')
  const pic = [...doc.getElementsByTagNameNS(NS_P, 'pic')].find((p) =>
    p.getElementsByTagNameNS(NS_P, 'cNvPr')[0].getAttribute('descr').includes('d.unifiedLogo'))
  const xfrm = pic.getElementsByTagNameNS(NS_A, 'xfrm')[0]
  const off = xfrm.getElementsByTagNameNS(NS_A, 'off')[0]
  const ext = xfrm.getElementsByTagNameNS(NS_A, 'ext')[0]
  return {
    x: +off.getAttribute('x'), y: +off.getAttribute('y'),
    cx: +ext.getAttribute('cx'), cy: +ext.getAttribute('cy')
  }
}

function validate(box, img, frame) {
  const imgRatio = img.width / img.height
  const boxRatio = box.cx / box.cy
  const tol = 0.5 / box.cx + 0.5 / box.cy + 1e-12
  const relErr = Math.abs(boxRatio - imgRatio) / imgRatio
  const inside = box.x >= frame.x && box.y >= frame.y &&
    box.x + box.cx <= frame.x + frame.cx && box.y + box.cy <= frame.y + frame.cy
  const centred = Math.abs((box.x - frame.x) - (frame.x + frame.cx - box.x - box.cx)) <= 1 &&
    Math.abs((box.y - frame.y) - (frame.y + frame.cy - box.y - box.cy)) <= 1
  const deformed = relErr > tol
  return {
    deformed,
    relErrPct: +(relErr * 100).toFixed(2),
    inside,
    centred,
    status: deformed ? 'DEFORMADO' : (inside && centred ? 'OK' : 'REVISAR')
  }
}

async function measure(pptxPath, img, frame) {
  const zip = await JSZip.loadAsync(fs.readFileSync(pptxPath))
  const box = logoPic(await zip.file('ppt/slides/slide1.xml').async('string'))
  const media = await zip.file('ppt/media/image1.png').async('nodebuffer')
  return { box, mediaMatchesLogo: media.length === img.buf.length && media.equals(img.buf), validation: validate(box, img, frame) }
}

async function main() {
  const templateZip = await JSZip.loadAsync(fs.readFileSync(path.join(ROOT, 'assets/template/test_pptx_file.pptx')))
  const tplPic = logoPic(await templateZip.file('ppt/slides/slide1.xml').async('string'))
  const frame = { x: tplPic.x, y: tplPic.y, cx: tplPic.cx, cy: tplPic.cy }

  const out = { frame, frameRatio: +(frame.cx / frame.cy).toFixed(4), scenarios: {} }
  for (const s of SCENARIOS) {
    const buf = fs.readFileSync(path.join(ROOT, 'assets/logos', s.logo))
    const size = pngSize(buf)
    const img = { ...size, buf }
    const name = s.file || s.key
    const base = await measure(path.join(ROOT, 'output/baseline', `branded_${name}.pptx`), img, frame)
    const cont = await measure(path.join(ROOT, 'output', `branded_${name}.pptx`), img, frame)
    out.scenarios[s.key] = {
      logoFile: s.logo,
      logo: { width: size.width, height: size.height, ratio: +(size.width / size.height).toFixed(4) },
      baseline: { file: `baseline_${name}`, ...base, mediaMatchesLogo: base.mediaMatchesLogo },
      contain: { file: `contain_${name}`, ...cont, mediaMatchesLogo: cont.mediaMatchesLogo }
    }
    console.log(`${s.key}: baseline=${base.validation.status} (${base.validation.relErrPct}%)  contain=${cont.validation.status} (${cont.validation.relErrPct}%)`)
  }
  const json = JSON.stringify(out, null, 2) + '\n'
  const dest = path.join(__dirname, 'data.json')
  fs.writeFileSync(dest, json)
  // data.js permite abrir index.html con doble clic (file://) sin servidor.
  fs.writeFileSync(path.join(__dirname, 'data.js'), `window.REVIEW_DATA = ${JSON.stringify(out, null, 2)};\n`)
  console.log('wrote', dest, 'and data.js')
}

main().catch((e) => { console.error(e.message); process.exit(1) })
