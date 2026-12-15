import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'

const read = (file: string): string => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
const { version } = JSON.parse(read('package.json')) as { version: string }

describe('release details agree', () => {
  it('the README links to the current version', () => {
    const linked = [...read('README.md').matchAll(/releases\/download\/v([\d.]+)\/\S*?(\d+\.\d+\.\d+)/g)]
    expect(linked.length).toBe(3)
    for (const [, tag, file] of linked) expect([tag, file]).toEqual([version, version])
  })
  it('the changelog describes the current version', () => {
    expect(read('CHANGELOG.md')).toContain(`## [${version}]`)
  })
})
