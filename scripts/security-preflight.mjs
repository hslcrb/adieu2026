import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { deploymentMode, scanBytes } from './security.mjs'

// Reject lockfile changes that would allow a new registry, unchecked tarball,
// workspace link or a dependency with in-band credentials.
export function checkLock(lock) {
  if (lock.lockfileVersion !== 3 || !lock.packages?.['']) throw new Error('Expected a version 3 npm lock')
  for (const [name, entry] of Object.entries(lock.packages)) {
    if (!name) continue
    if (!/^https:\/\/registry\.npmjs\.org\/[^?#\\\s]+$/.test(entry.resolved ?? '') ||
        !/^sha512-[A-Za-z0-9+/]{86}==$/.test(entry.integrity ?? '') || entry.link) {
      throw new Error('Unexpected package source or missing SHA-512 integrity')
    }
  }
}

const unsafeSinks = [
  { name: 'eval', pattern: /\beval\s*\(/ },
  { name: 'Function', pattern: /\bnew\s+Function\s*\(/ },
  { name: 'innerHTML', pattern: /\.(?:inner|outer)HTML\s*=/ },
  { name: 'document.write', pattern: /\bdocument\.write(?:ln)?\s*\(/ },
  { name: 'javascript-url', pattern: /['"`]\s*javascript:/i },
]

// Block dangerous dynamic-code and DOM XSS sinks in application source files.
export function checkSinks(source, relPath) {
  for (const { name, pattern } of unsafeSinks) {
    if (pattern.test(source)) {
      throw new Error(`Unsafe ${name} sink detected in ${relPath}`)
    }
  }
}

export function preflight(root, env) {
  let lock
  try { lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')) }
  catch { throw new Error('Missing or invalid dependency lock') }
  checkLock(lock)
  for (const name of ['app', 'components', 'lib', 'public', 'worker']) {
    const dir = join(root, name)
    for (const file of readdirSync(dir, { recursive: true, withFileTypes: true })) {
      if (file.isSymbolicLink()) throw new Error('Unexpected link in application source')
      if (!file.isFile() || !/\.(?:tsx?|jsx?|mjs|css|svg|html|json|webmanifest)$/i.test(file.name)) continue
      const fullPath = join(file.parentPath, file.name)
      const bytes = readFileSync(fullPath)
      scanBytes(bytes, env, name === 'worker')
      if (/\.(?:tsx?|jsx?|mjs)$/i.test(file.name)) {
        checkSinks(bytes.toString('utf8'), fullPath.slice(root.length + 1))
      }
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const mode = deploymentMode(['--check', ...process.argv.slice(2)], process.env)
  preflight(process.cwd(), process.env)
  console.log('Checked application sources and lockfile for', mode.target)
}
