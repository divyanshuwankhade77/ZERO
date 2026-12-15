import { describe, expect, it } from 'vitest'
import { hostOs, linuxFromRelease } from '../src/main/hostOs'
import { osForMessage } from '../src/renderer/src/lib/osDetect'
import type { TargetOS } from '../src/shared/types'

describe('which system Zero runs on', () => {
  it.each<[string, string, TargetOS]>([
    ['Kali', 'PRETTY_NAME="Kali GNU/Linux Rolling"\nID=kali\nID_LIKE=debian\n', 'kali'],
    ['Ubuntu', 'NAME="Ubuntu"\nID=ubuntu\nID_LIKE=debian\n', 'ubuntu'],
    ['Debian', 'NAME="Debian GNU/Linux"\nID=debian\n', 'ubuntu'],
    ['Linux Mint', 'ID=linuxmint\nID_LIKE="ubuntu debian"\n', 'ubuntu'],
    ['Fedora', 'NAME="Fedora Linux"\nID=fedora\n', 'linux'],
    ['an empty file', '', 'linux']
  ])('recognises %s', (_name, release, expected) => {
    expect(linuxFromRelease(release)).toBe(expected)
  })

  it('matches the computer running this test', () => {
    const expected: Partial<Record<NodeJS.Platform, TargetOS[]>> = { win32: ['windows'], darwin: ['macos'], linux: ['kali', 'ubuntu', 'linux'] }
    expect(expected[process.platform]).toContain(hostOs())
  })
})

describe('which system a question is about', () => {
  const auto = { os: 'windows' as TargetOS, osAuto: true }
  it.each<[string, TargetOS]>([
    ['my wifi is slow', 'windows'],
    ["I'm on Kali, how do I list ports?", 'kali'],
    ['my laptop runs Ubuntu', 'ubuntu'],
    ['sudo: apt: command not found', 'linux'],
    ['how do I scan for ports on Windows machines', 'windows']
  ])('"%s" is about %s', (text, expected) => {
    expect(osForMessage(auto, text, 'windows')).toBe(expected)
  })

  it('never changes a system the user picked in the menu', () => {
    expect(osForMessage({ os: 'macos' }, "I'm on Kali", 'windows')).toBe('macos')
  })
})
