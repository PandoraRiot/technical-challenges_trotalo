'use strict'

const path = require('path')
const JSZip = require('jszip')
const { DOMParser, XMLSerializer } = require('@xmldom/xmldom')
const { readPngSize } = require('./png')
const { computeContain } = require('./fit')

const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const NS_P = 'http://schemas.openxmlformats.org/presentationml/2006/main'
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const NS_PKG_RELS = 'http://schemas.openxmlformats.org/package/2006/relationships'

const SLIDE1 = 'ppt/slides/slide1.xml'
const SLIDE1_RELS = 'ppt/slides/_rels/slide1.xml.rels'
const UNIFIED_LOGO_MARKER = 'd.unifiedLogo'

/**
 * Replaces the logo of slide 1 and fits it inside the placeholder frame
 * ("contain"): the picture keeps its aspect ratio, is centred in the frame and
 * the blip is not stretched. Only <a:off> and <a:ext> of the logo picture change.
 *
 * Everything is validated before the package is modified. Returns the new
 * .pptx as a Buffer plus a report with the numbers used.
 */
async function buildBrandedPptx({ templateBuffer, logoBuffer }) {
  const imageSize = readPngSize(logoBuffer)

  const zip = await JSZip.loadAsync(templateBuffer).catch(() => {
    throw new Error('La plantilla no es un archivo PPTX (ZIP) válido')
  })
  const slideEntry = zip.file(SLIDE1)
  const relsEntry = zip.file(SLIDE1_RELS)
  if (!slideEntry || !relsEntry) {
    throw new Error('La plantilla no tiene slide1 o sus relaciones')
  }

  const slideDoc = parseXml(await slideEntry.async('string'), SLIDE1)
  const relsDoc = parseXml(await relsEntry.async('string'), SLIDE1_RELS)

  const pic = findLogoPic(slideDoc)
  const embedId = findEmbedId(pic)
  const rel = findRelationship(relsDoc, embedId, SLIDE1_RELS)
  const mediaPath = resolveTarget('ppt/slides', rel.target)

  if (!mediaPath.toLowerCase().endsWith('.png')) {
    throw new Error(`La imagen de la plantilla no es PNG (${mediaPath}); el logo se escribiría en un formato incompatible`)
  }
  if (!zip.file(mediaPath)) {
    throw new Error(`La imagen referenciada no existe en el paquete: ${mediaPath}`)
  }
  await assertNotSharedMedia(zip, mediaPath)

  const frame = readFrame(pic)
  const fit = computeContain(frame, imageSize)

  setBoxAttributes(pic, fit)

  // createFolders: false keeps the package's entry list identical (no synthetic "ppt/" folders).
  const noFolders = { createFolders: false }
  zip.file(SLIDE1, serializeKeepingProlog(slideDoc, await slideEntry.async('string')), noFolders)
  zip.file(mediaPath, logoBuffer, noFolders)

  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
  return {
    buffer,
    report: { mediaPath, imageSize, frame, fit }
  }
}

/**
 * xmldom normalises the line break after the XML declaration (\r\n -> \n).
 * We keep the original prolog byte for byte so the only difference in the
 * output is the logo's <a:off>/<a:ext>.
 */
function serializeKeepingProlog(doc, originalXml) {
  const originalProlog = /^<\?xml[^>]*\?>\s*/.exec(originalXml)?.[0] ?? ''
  const body = new XMLSerializer().serializeToString(doc).replace(/^<\?xml[^>]*\?>\s*/, '')
  return originalProlog + body
}

function parseXml(xml, name) {
  const errors = []
  const doc = new DOMParser({
    onError(level, msg) {
      if (level === 'error' || level === 'fatalError') errors.push(msg)
    }
  }).parseFromString(xml, 'text/xml')
  if (errors.length || !doc.documentElement) {
    throw new Error(`XML inválido en ${name}: ${errors[0] || 'sin elemento raíz'}`)
  }
  return doc
}

function findLogoPic(slideDoc) {
  const pics = [...slideDoc.getElementsByTagNameNS(NS_P, 'pic')].filter((pic) => {
    const cNvPr = pic.getElementsByTagNameNS(NS_P, 'cNvPr')[0]
    return cNvPr && (cNvPr.getAttribute('descr') || '').includes(UNIFIED_LOGO_MARKER)
  })
  if (pics.length === 0) {
    throw new Error(`No hay ningún <p:pic> con el marcador "${UNIFIED_LOGO_MARKER}" en slide1`)
  }
  if (pics.length > 1) {
    throw new Error(`Hay ${pics.length} imágenes con el marcador "${UNIFIED_LOGO_MARKER}"; se esperaba una`)
  }
  return pics[0]
}

function findEmbedId(pic) {
  const blip = pic.getElementsByTagNameNS(NS_A, 'blip')[0]
  const id = blip && blip.getAttributeNS(NS_R, 'embed')
  if (!id) {
    throw new Error('El logo no tiene <a:blip r:embed>')
  }
  return id
}

function findRelationship(relsDoc, id, relsName) {
  const rel = [...relsDoc.getElementsByTagNameNS(NS_PKG_RELS, 'Relationship')]
    .find((r) => r.getAttribute('Id') === id)
  if (!rel) {
    throw new Error(`La relación ${id} no existe en ${relsName}`)
  }
  if (rel.getAttribute('TargetMode') === 'External') {
    throw new Error(`La relación ${id} apunta a un recurso externo; no se puede reemplazar`)
  }
  if (!/\/image$/.test(rel.getAttribute('Type') || '')) {
    throw new Error(`La relación ${id} no es de tipo imagen`)
  }
  return { target: rel.getAttribute('Target') }
}

/** Resolves a relationship target (relative or absolute) to a package path. */
function resolveTarget(sourceDir, target) {
  if (target.startsWith('/')) return path.posix.normalize(target.slice(1))
  return path.posix.normalize(path.posix.join(sourceDir, target))
}

/**
 * Fails if any other part of the package references the same media file.
 * Overwriting a shared image would silently change other slides or layouts.
 */
async function assertNotSharedMedia(zip, mediaPath) {
  const relsFiles = Object.keys(zip.files).filter((name) => name.endsWith('.rels') && !zip.files[name].dir)
  let references = 0
  for (const relsName of relsFiles) {
    const doc = parseXml(await zip.file(relsName).async('string'), relsName)
    // Parts live one level above their "_rels" folder ("_rels/.rels" belongs to the package root).
    const partDir = path.posix.dirname(path.posix.dirname(relsName))
    for (const rel of doc.getElementsByTagNameNS(NS_PKG_RELS, 'Relationship')) {
      if (rel.getAttribute('TargetMode') === 'External') continue
      const target = rel.getAttribute('Target') || ''
      if (resolveTarget(partDir === '.' ? '' : partDir, target) === mediaPath) references++
    }
  }
  if (references !== 1) {
    throw new Error(`La imagen ${mediaPath} está referenciada ${references} veces; compartirla haría cambiar otras partes`)
  }
}

/** Reads <a:xfrm> of the logo and rejects layouts this script cannot fit correctly. */
function readFrame(pic) {
  const spPr = childNs(pic, NS_P, 'spPr')
  const xfrm = spPr && childNs(spPr, NS_A, 'xfrm')
  if (!xfrm) {
    throw new Error('El logo no tiene <a:xfrm> en <p:spPr>')
  }
  if (Number(xfrm.getAttribute('rot') || 0) !== 0 || xfrm.getAttribute('flipH') === '1' || xfrm.getAttribute('flipV') === '1') {
    throw new Error('El marco del logo está rotado o volteado; no soportado')
  }

  const blipFill = childNs(pic, NS_P, 'blipFill')
  if (blipFill && childNs(blipFill, NS_A, 'tile')) {
    throw new Error('El logo usa relleno en mosaico (a:tile); no soportado')
  }
  const srcRect = blipFill && childNs(blipFill, NS_A, 'srcRect')
  if (srcRect && [...srcRect.attributes].some((a) => Number(a.value) !== 0)) {
    throw new Error('El logo tiene recorte (a:srcRect); no soportado')
  }

  const off = childNs(xfrm, NS_A, 'off')
  const ext = childNs(xfrm, NS_A, 'ext')
  if (!off || !ext) {
    throw new Error('El <a:xfrm> del logo no tiene <a:off> y <a:ext>')
  }
  return {
    x: readInt(off, 'x'),
    y: readInt(off, 'y'),
    cx: readInt(ext, 'cx'),
    cy: readInt(ext, 'cy')
  }
}

function setBoxAttributes(pic, box) {
  const xfrm = childNs(childNs(pic, NS_P, 'spPr'), NS_A, 'xfrm')
  const off = childNs(xfrm, NS_A, 'off')
  const ext = childNs(xfrm, NS_A, 'ext')
  off.setAttribute('x', String(box.x))
  off.setAttribute('y', String(box.y))
  ext.setAttribute('cx', String(box.cx))
  ext.setAttribute('cy', String(box.cy))
}

function childNs(parent, ns, localName) {
  for (const child of parent.childNodes) {
    if (child.nodeType === 1 && child.localName === localName && child.namespaceURI === ns) {
      return child
    }
  }
  return null
}

function readInt(el, attr) {
  const raw = el.getAttribute(attr)
  const value = Number(raw)
  if (raw === '' || !Number.isInteger(value)) {
    throw new Error(`Atributo ${attr} no entero en el marco del logo: "${raw}"`)
  }
  return value
}

module.exports = { buildBrandedPptx, resolveTarget, UNIFIED_LOGO_MARKER }
