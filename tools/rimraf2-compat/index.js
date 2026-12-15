'use strict'
// rimraf 2 (used by the "temp" helper inside the installer builder) pulls in the unpatched glob 7.
// Deleting a folder is built into Node now, so this does the same with fs.rm.
const fs = require('fs')

function settings(opts) {
  const tries = opts && Number(opts.maxBusyTries)
  return { recursive: true, force: true, maxRetries: tries > 0 ? tries : 3 }
}

function rimraf(target, opts, cb) {
  if (typeof opts === 'function') {
    cb = opts
    opts = {}
  }
  fs.rm(target, settings(opts), (err) => cb && cb(err || null))
}

rimraf.sync = (target, opts) => fs.rmSync(target, settings(opts))

module.exports = rimraf