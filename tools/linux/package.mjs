// Turns dist/linux-unpacked into a .deb (Debian, Ubuntu, Kali, Mint) and a .tar.gz (any distro).
// electron-builder can't make a .deb on Windows, and Windows has no Linux file permissions,
// so this writes both archives itself and sets every owner and permission explicitly.
import { createReadStream, createWriteStream, existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { once } from 'node:events'
import { finished, pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { createGzip, gzipSync } from 'node:zlib'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const dist = join(root, 'dist')
const app = join(dist, 'linux-unpacked')
const text = (name) => Buffer.from(readFileSync(join(here, name), 'utf8').replace(/\r\n/g, '\n'))
const mtime = Math.floor(Date.now() / 1000)

if (!existsSync(join(app, 'zero'))) throw new Error('dist/linux-unpacked is missing. Run: npm run dist:linux')

/** Programs need the "executable" permission; everything else is a plain file. */
const EXECUTABLE = new Set(['zero', 'chrome-sandbox', 'chrome_crashpad_handler'])

function tarHeader({ name, size = 0, mode, type, link = '' }) {
  const h = Buffer.alloc(512)
  if (Buffer.byteLength(name) > 100 || Buffer.byteLength(link) > 100) throw new Error(`Path too long: ${name}`)
  const octal = (value, at, length) => h.write(value.toString(8).padStart(length - 1, '0') + '\0', at, 'ascii')
  h.write(name, 0)
  octal(mode, 100, 8)
  octal(0, 108, 8) // owner: root
  octal(0, 116, 8) // group: root
  octal(size, 124, 12)
  octal(mtime, 136, 12)
  h.write('        ', 148)
  h.write(type, 156)
  h.write(link, 157)
  h.write('ustar\x0000', 257, 'latin1')
  h.write('root', 265)
  h.write('root', 297)
  let sum = 0
  for (const byte of h) sum += byte
  h.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 'ascii')
  return h
}
const padding = (size) => Buffer.alloc((512 - (size % 512)) % 512)

async function writeTarGz(file, entries) {
  const gzip = createGzip({ level: 9 })
  const out = createWriteStream(file)
  const done = pipeline(gzip, out)
  const write = async (chunk) => {
    if (!gzip.write(chunk)) await once(gzip, 'drain')
  }
  for (const e of entries) {
    if (e.type === 'dir') await write(tarHeader({ name: `${e.name}/`, mode: 0o755, type: '5' }))
    else if (e.type === 'link') await write(tarHeader({ name: e.name, mode: 0o777, type: '2', link: e.to }))
    else {
      const size = e.data ? e.data.length : statSync(e.path).size
      await write(tarHeader({ name: e.name, size, mode: e.mode ?? 0o644, type: '0' }))
      if (e.data) await write(e.data)
      else for await (const chunk of createReadStream(e.path)) await write(chunk)
      await write(padding(size))
    }
  }
  gzip.end(Buffer.alloc(1024))
  await done
}

function folder(path, name) {
  const entries = [{ type: 'dir', name }]
  for (const item of readdirSync(path, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const full = join(path, item.name)
    if (item.isDirectory()) entries.push(...folder(full, `${name}/${item.name}`))
    else entries.push({ name: `${name}/${item.name}`, path: full, mode: EXECUTABLE.has(item.name) ? 0o755 : 0o644 })
  }
  return entries
}

const launcher = { data: text('zero-launcher.sh'), mode: 0o755 }

// ---------- .tar.gz ----------
const top = `zero-${pkg.version}-linux-x64`
const tarball = join(dist, `${top}.tar.gz`)
await writeTarGz(tarball, [
  ...folder(app, top),
  { ...launcher, name: `${top}/start-zero.sh` },
  { name: `${top}/zero.png`, path: join(here, 'icons', '512.png') }
])

// ---------- .deb ----------
const dir = (name) => ({ type: 'dir', name })
const data = [
  dir('.'),
  dir('./opt'),
  ...folder(app, './opt/Zero'),
  { ...launcher, name: './opt/Zero/start-zero.sh' },
  { name: './opt/Zero/resources/apparmor-profile', data: text('apparmor-profile') },
  dir('./usr'),
  dir('./usr/bin'),
  { type: 'link', name: './usr/bin/zero', to: '/opt/Zero/start-zero.sh' },
  dir('./usr/share'),
  dir('./usr/share/applications'),
  { name: './usr/share/applications/zero.desktop', data: text('zero.desktop') },
  dir('./usr/share/icons'),
  dir('./usr/share/icons/hicolor'),
  ...[32, 48, 64, 128, 256, 512].flatMap((s) => [
    dir(`./usr/share/icons/hicolor/${s}x${s}`),
    dir(`./usr/share/icons/hicolor/${s}x${s}/apps`),
    { name: `./usr/share/icons/hicolor/${s}x${s}/apps/zero.png`, path: join(here, 'icons', `${s}.png`) }
  ])
]
const installedKb = Math.ceil(data.reduce((n, e) => n + (e.path ? statSync(e.path).size : (e.data?.length ?? 0)), 0) / 1024)
const control = `Package: zero-mentor
Version: ${pkg.version}
Architecture: amd64
Maintainer: Zero <noreply@localhost>
Installed-Size: ${installedKb}
Depends: libgtk-3-0t64 | libgtk-3-0, libnss3, libxss1, libxtst6, libatspi2.0-0t64 | libatspi2.0-0, libasound2t64 | libasound2, libgbm1, libsecret-1-0, xdg-utils
Suggests: gnome-keyring
Section: utils
Priority: optional
Description: AI mentor for beginners
 Zero helps beginners fix cybersecurity, Linux, Windows and networking
 problems one step at a time. It never runs commands for you.
`
const controlTar = join(dist, 'control.tmp.tar.gz')
const dataTar = join(dist, 'data.tmp.tar.gz')
await writeTarGz(controlTar, [
  dir('.'),
  { name: './control', data: Buffer.from(control) },
  { name: './postinst', data: text('postinst'), mode: 0o755 },
  { name: './prerm', data: text('prerm'), mode: 0o755 }
])
await writeTarGz(dataTar, data)

const deb = join(dist, `zero_${pkg.version}_amd64.deb`)
const out = createWriteStream(deb)
const member = (name, size) =>
  `${name.padEnd(16)}${String(mtime).padEnd(12)}${'0'.padEnd(6)}${'0'.padEnd(6)}${'100644'.padEnd(8)}${String(size).padEnd(10)}\`\n`
out.write('!<arch>\n' + member('debian-binary', 4) + '2.0\n')
for (const [name, path] of [['control.tar.gz', controlTar], ['data.tar.gz', dataTar]]) {
  const size = statSync(path).size
  out.write(member(name, size))
  for await (const chunk of createReadStream(path)) if (!out.write(chunk)) await once(out, 'drain')
  if (size % 2) out.write('\n')
}
out.end()
await finished(out)
rmSync(controlTar)
rmSync(dataTar)

for (const file of [deb, tarball]) console.log(`${file}  ${(statSync(file).size / 1e6).toFixed(1)} MB`)
