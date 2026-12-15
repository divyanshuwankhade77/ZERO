'use strict'
// The installer builder's @electron/asar still calls glob the old (version 7) way, and glob 7 has
// known, unpatched security issues. This gives it the same calls using Node's own fs.glob,
// so no third-party glob code runs at all. Paths use "/" like glob 7 did.
const fs = require('fs')
const path = require('path')

const MAGIC = /[*?[\]{}]|[!@+]\(/

function toPosix(file) {
  return file.split(path.sep).join('/')
}

function nodeOptions(opts) {
  const o = {}
  if (opts && opts.cwd) o.cwd = opts.cwd
  if (opts && opts.ignore) {
    const ignore = [].concat(opts.ignore)
    o.exclude = (file) => ignore.some((p) => path.matchesGlob(toPosix(String(file)), p))
  }
  return o
}

function globSync(pattern, opts) {
  return fs.globSync(pattern, nodeOptions(opts)).map(toPosix)
}

async function globAsync(pattern, opts) {
  const found = []
  for await (const file of fs.promises.glob(pattern, nodeOptions(opts))) found.push(toPosix(file))
  return found
}

function glob(pattern, opts, cb) {
  if (typeof opts === 'function') {
    cb = opts
    opts = {}
  }
  const promise = globAsync(pattern, opts)
  if (typeof cb !== 'function') return promise
  promise.then((found) => cb(null, found), (err) => cb(err))
}

glob.glob = glob
glob.sync = globSync
glob.globSync = globSync
glob.hasMagic = (pattern) => MAGIC.test(String(pattern))

module.exports = glob