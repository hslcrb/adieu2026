import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

// Each checkout can be built on its own, including Workers Builds.
const root = fileURLToPath(new URL('../', import.meta.url))
for (const repo of ['thehanbom','hanbom-gyobok','years-counting','memorial-12.29']) {
  const privateFolder = join(root, '..', repo, 'directory')
  const worker = readFileSync(join(root,'directory','worker.mjs'))
  if (process.argv.includes('--write')) {
    mkdirSync(privateFolder,{recursive:true})
    writeFileSync(join(privateFolder,'worker.mjs'),worker)
  } else if (!worker.equals(readFileSync(join(privateFolder,'worker.mjs'))))
    throw Error(repo + ': outdated directory worker')
  const folder = join(root, '..', repo, 'mesh')
  for (const file of ['edge.js','edge.d.ts','panel.js','panel.d.ts','check.js','radio.js']) {
    const source = readFileSync(join(root, 'mesh', file))
    const path = join(folder, file)
    if (process.argv.includes('--write')) {
      mkdirSync(folder, {recursive:true})
      writeFileSync(path, source)
    } else if (!source.equals(readFileSync(path))) throw Error(repo + ': outdated ' + file)
  }
}
