'use strict'

/**
 * Replaces the logo in the template and fits it inside the placeholder frame
 * ("contain"), so it is never stretched. See SOLUTION.md for the full explanation.
 *
 * Usage:
 *   node scripts/replace-logo.js --logo path/to/logo.png
 *   node scripts/replace-logo.js --use-reference-logos
 *   npm run replace -- --logo assets/logos/square.png
 *
 * Produces:
 *   output/branded_square.pptx
 *   output/branded_h_rectangle.pptx
 *   output/branded_v_rectangle.pptx
 *
 * All three files are built in memory first. If any logo is invalid, nothing is
 * written. Files are published with a temporary name and then renamed.
 */

const fs = require('fs')
const path = require('path')
const { buildBrandedPptx } = require('./lib/pptx-logo')

const ROOT = path.join(__dirname, '..')
const TEMPLATE_PATH = path.join(ROOT, 'assets', 'template', 'test_pptx_file.pptx')
const OUTPUT_DIR = path.join(ROOT, 'output')

const VARIANTS = [
  { key: 'square', logoFile: 'square.png' },
  { key: 'h_rectangle', logoFile: 'h_rectangle.png' },
  { key: 'v_rectangle', logoFile: 'v_rectangle.png' }
]

function parseArgs(argv) {
  const args = { logo: null, useReferenceLogos: false }
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--logo' && argv[i + 1]) {
      args.logo = path.resolve(argv[++i])
    }
    if (argv[i] === '--use-reference-logos') {
      args.useReferenceLogos = true
    }
  }
  return args
}

function logoPathFor(variant, args) {
  return args.useReferenceLogos || !args.logo
    ? path.join(ROOT, 'assets', 'logos', variant.logoFile)
    : args.logo
}

/** Builds all variants in memory. Throws before anything is written to disk. */
async function buildAll(templateBuffer, args) {
  const results = []
  for (const variant of VARIANTS) {
    const logoPath = logoPathFor(variant, args)
    if (!fs.existsSync(logoPath)) {
      throw new Error(`Logo no encontrado: ${logoPath}`)
    }
    const { buffer, report } = await buildBrandedPptx({
      templateBuffer,
      logoBuffer: fs.readFileSync(logoPath)
    }).catch((err) => {
      throw new Error(`${path.basename(logoPath)}: ${err.message}`)
    })
    results.push({
      variant,
      logoPath,
      buffer,
      report,
      outputPath: path.join(OUTPUT_DIR, `branded_${variant.key}.pptx`)
    })
  }
  return results
}

/** Writes every .tmp first, then renames them. Limits partial output sets. */
function publish(results) {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true })
  const temps = results.map((r) => {
    const tmp = `${r.outputPath}.tmp`
    fs.writeFileSync(tmp, r.buffer)
    return tmp
  })
  results.forEach((r, i) => fs.renameSync(temps[i], r.outputPath))
}

async function main() {
  const args = parseArgs(process.argv)

  if (!fs.existsSync(TEMPLATE_PATH)) {
    throw new Error(`Falta la plantilla: ${TEMPLATE_PATH}`)
  }
  const templateBuffer = fs.readFileSync(TEMPLATE_PATH)

  const results = await buildAll(templateBuffer, args)
  publish(results)

  for (const r of results) {
    const { frame, fit } = r.report
    console.log(`Wrote ${r.outputPath} (logo: ${path.basename(r.logoPath)}, ${fit.cx}x${fit.cy} EMU in frame ${frame.cx}x${frame.cy})`)
  }
  console.log('\nOpen the three files in PowerPoint and check that the logos keep their proportions.')
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message)
    process.exit(1)
  })
}

module.exports = { buildBrandedPptx, parseArgs, VARIANTS, TEMPLATE_PATH, OUTPUT_DIR }
