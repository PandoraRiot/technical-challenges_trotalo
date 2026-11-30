'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')

const ROOT = path.join(__dirname, '..')
const SCRIPT = path.join(ROOT, 'scripts', 'replace-logo.js')
const OUTPUT = path.join(ROOT, 'output')
const OUTPUTS = ['branded_square.pptx', 'branded_h_rectangle.pptx', 'branded_v_rectangle.pptx']

function run(args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' })
}

/** Snapshot of the outputs (existence, size, mtime) to prove nothing was written. */
function snapshotOutputs() {
  return OUTPUTS.map((name) => {
    const p = path.join(OUTPUT, name)
    if (!fs.existsSync(p)) return `${name}:absent`
    const st = fs.statSync(p)
    return `${name}:${st.size}:${st.mtimeMs}`
  }).concat(fs.readdirSync(OUTPUT).filter((f) => f.endsWith('.tmp')).map((f) => `tmp:${f}`))
}

test('logo inexistente: sale con código 1 y no escribe nada', () => {
  const before = snapshotOutputs()
  const res = run(['--logo', path.join(os.tmpdir(), 'no-existe-logo.png')])
  assert.equal(res.status, 1)
  assert.match(res.stderr, /Logo no encontrado/)
  assert.deepEqual(snapshotOutputs(), before)
})

test('logo inválido: sale con código 1 y no toca ninguna salida', () => {
  const bad = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'logo-test-')), 'bad.png')
  fs.writeFileSync(bad, Buffer.from('esto no es un png, es texto de relleno para el test'))
  const before = snapshotOutputs()
  const res = run(['--logo', bad])
  assert.equal(res.status, 1)
  assert.match(res.stderr, /bad\.png: Logo inválido/)
  assert.deepEqual(snapshotOutputs(), before)
})
