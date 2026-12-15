import { readFileSync } from 'fs'
import type { TargetOS } from '@shared/types'

/** Which Linux this is, from the text of /etc/os-release. Exported for tests. */
export function linuxFromRelease(text: string): TargetOS {
  const field = (name: string): string[] => {
    const m = new RegExp(`^${name}=["']?([^"'\\n]*)`, 'm').exec(text)
    return m ? m[1].toLowerCase().trim().split(/\s+/) : []
  }
  if (field('ID').includes('kali')) return 'kali'
  return [...field('ID'), ...field('ID_LIKE')].some((id) => id === 'ubuntu' || id === 'debian') ? 'ubuntu' : 'linux'
}

let cached: TargetOS | null = null

/** The system Zero is running on. Only reads one public file; runs no command. */
export function hostOs(): TargetOS {
  if (cached) return cached
  if (process.platform === 'win32') cached = 'windows'
  else if (process.platform === 'darwin') cached = 'macos'
  else if (process.platform === 'linux') {
    cached = 'linux'
    for (const file of ['/etc/os-release', '/usr/lib/os-release']) {
      try {
        cached = linuxFromRelease(readFileSync(file, 'utf8'))
        break
      } catch {
        // Try the next place.
      }
    }
  } else cached = 'unknown'
  return cached
}
