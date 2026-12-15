// Zero's command safety checker. Runs on every command the AI suggests and on commands the
// user pastes. It is a second safety net next to the AI's own warnings: it can miss things,
// but it never depends on the model getting it right.
//
// Two levels:
// - danger:  can destroy data, break the system or switch off its protection. Often no undo.
// - caution: changes the system in a normal, reversible way (installs, services, settings).

export type SafetyLevel = 'safe' | 'caution' | 'danger'

interface Rule {
  level: Exclude<SafetyLevel, 'safe'>
  test: RegExp | ((line: string) => boolean)
  /** Plain words, read as "This command …". */
  reason: string
  /** A checked safer way to do the same job. */
  safer?: string
}

const SYSTEM_DIRS = String.raw`(\/|\/\*|\/(etc|usr|bin|sbin|boot|lib\w*|var|opt|root|home|dev|proc|sys)\/?\*?)`

/** rm with a recursive flag aimed at /, ~, *, or a system folder. */
function wideRecursiveDelete(line: string): boolean {
  const m = /(^|[\s;&|(])(sudo\s+)?rm\s+(.*)$/.exec(line)
  if (!m) return false
  const args = m[3].split(/\s+/)
  const recursive = args.some((a) => /^-[a-zA-Z]*[rR]/.test(a) || a === '--recursive')
  if (!recursive) return false
  return args.some((a) => new RegExp(`^${SYSTEM_DIRS}$`).test(a) || /^(~|~\/\*?|\$HOME\/?\*?|\*|\.\/?\*|\.\.?\/?|--no-preserve-root)$/.test(a))
}

/** Windows: recursive delete of a drive root, the user folder, or Windows itself. */
const WIN_WIDE_DELETE =
  /\b(Remove-Item|rm|del|erase|rd|rmdir|ri)\b.*(\s|^)["']?([a-z]:\\?(\*|\\\*)?|[a-z]:\\(Windows|Program Files[^"'\s]*|Users)(\\\*|\\)?|\$env:(SystemRoot|windir|USERPROFILE|ProgramFiles)|~|\$HOME)["']?(\s|$)/i

const RULES: Rule[] = [
  // ---- danger: data loss ----
  { level: 'danger', test: wideRecursiveDelete, reason: 'deletes a whole folder tree such as your home folder or the system itself. Linux has no recycle bin, so this cannot be undone' },
  { level: 'danger', test: /--no-preserve-root/, reason: 'turns off the protection that stops you from deleting the entire system' },
  { level: 'danger', test: (l) => WIN_WIDE_DELETE.test(l) && /(-Recurse|\/s\b|-r\b)/i.test(l), reason: 'deletes a whole drive, your user folder or Windows files. This cannot be undone' },
  { level: 'danger', test: /\bdd\b.*\bof=\/dev\//, reason: 'writes raw data straight onto a disk. One wrong letter in the device name wipes the wrong drive' },
  { level: 'danger', test: /\b(mkfs(\.\w+)?|wipefs|mkswap)\b/, reason: 'formats a disk or partition, which erases everything on it' },
  { level: 'danger', test: /\b(fdisk|parted|gdisk|sgdisk|cfdisk)\b.*\/dev\//, reason: 'changes disk partitions. A mistake can make the whole disk unreadable' },
  { level: 'danger', test: /\bdiskpart\b|\b(Clear-Disk|Initialize-Disk|Remove-Partition|Format-Volume)\b/i, reason: 'changes or erases disks and partitions' },
  { level: 'danger', test: /\bformat(\.com)?\s+[a-z]:/i, reason: 'formats a drive, which erases everything on it' },
  { level: 'danger', test: /(^|[^2&])>\s*\/dev\/(sd[a-z]|nvme\d|hd[a-z]|vd[a-z]|mmcblk\d)/, reason: 'overwrites a disk directly and destroys its data' },
  { level: 'danger', test: /\bshred\b/, reason: 'destroys files so they can never be recovered' },
  { level: 'danger', test: /\b(mv|cp)\b.*\s\/dev\/null\s*$/, reason: 'moves files into /dev/null, which deletes them for good' },
  { level: 'danger', test: /:\s*\(\s*\)\s*\{.*:\s*\|\s*:.*\}/, reason: 'is a "fork bomb": it floods the computer with copies of itself until it freezes' },
  { level: 'danger', test: /\bcrontab\s+-r\b/, reason: 'deletes ALL your scheduled tasks at once, with no confirmation' },
  { level: 'danger', test: /\bgit\s+clean\s+-\w*[fx]\w*\s*-?\w*d|\bgit\s+clean\s+-\w*d\w*f/, reason: 'permanently deletes every untracked file in the project' },

  // ---- danger: running code you can't see ----
  { level: 'danger', test: /\b(curl|wget|fetch)\b[^|]*\|\s*(sudo\s+)?(ba|z|da)?sh\b|\b(ba|z)?sh\s+<\(\s*(curl|wget)/, reason: 'downloads a script from the internet and runs it immediately, without letting you read it first', safer: 'Download it to a file first (curl -fsSL URL -o install.sh), read it (less install.sh), and only then run it (bash install.sh). Only add sudo if the script really needs it' },
  { level: 'danger', test: /\b(iwr|irm|Invoke-WebRequest|Invoke-RestMethod|DownloadString|curl|wget)\b.*\|\s*(iex|Invoke-Expression)\b|\b(iex|Invoke-Expression)\s*\(?\s*(\(?\s*New-Object\s+Net\.WebClient|\(?\s*(iwr|irm|Invoke-WebRequest|Invoke-RestMethod))/i, reason: 'downloads code from the internet and runs it immediately, without letting you read it first', safer: 'Download it to a file first (Invoke-WebRequest URL -OutFile install.ps1), open it in Notepad to read it, and only then run it (.\\install.ps1)' },
  { level: 'danger', test: /\bbase64\s+(-d|--decode)\b.*\|\s*(sudo\s+)?(ba|z)?sh\b|\b(powershell|pwsh)(\.exe)?\b.*\s-(e|ec|enc|encodedcommand)\s+[A-Za-z0-9+/=]{16,}/i, reason: 'runs hidden (encoded) code. Attackers use this trick so you can\'t see what it does' },

  // ---- danger: switching off protection ----
  { level: 'danger', test: /\bSet-MpPreference\b.*-Disable\w+\s+(\$true|1)\b|\bAdd-MpPreference\b.*-Exclusion/i, reason: 'turns off or weakens Microsoft Defender antivirus' },
  { level: 'danger', test: /\bnetsh\s+(adv)?firewall\b.*\bstate\s+off\b|\bSet-NetFirewallProfile\b.*-Enabled\s+(False|\$false|0)\b/i, reason: 'turns off the Windows firewall' },
  { level: 'danger', test: /\bufw\s+disable\b|\bsystemctl\s+(stop|disable|mask)\s+(firewalld|ufw|apparmor|nftables)\b|\biptables\s+-F\b|\bsetenforce\s+0\b/, reason: 'turns off the firewall or a security system' },
  { level: 'danger', test: /\bSet-ExecutionPolicy\b.*\b(Unrestricted|Bypass)\b/i, reason: 'lets any PowerShell script run without checks', safer: 'Set-ExecutionPolicy -Scope CurrentUser RemoteSigned' },
  { level: 'danger', test: /\bchmod\s+(-\w+\s+)*(0?777|a\+rwx|o\+w)\b/, reason: 'lets every user on the computer change these files, a common security hole', safer: 'Give only what is needed: chmod 755 for folders and programs, chmod 644 for normal files, or chmod +x to make one script runnable' },
  { level: 'danger', test: new RegExp(String.raw`\b(chmod|chown|chgrp)\s+(-\w*R\w*|--recursive)\b.*\s${SYSTEM_DIRS}(\s|$)`), reason: 'changes owners or permissions for a whole system folder, which can stop Linux from booting or using sudo' },
  { level: 'danger', test: /\b(history\s+-c|wevtutil\s+cl|Clear-EventLog|Remove-EventLog)\b|\b(rm|truncate|shred)\b.*\/var\/log\b/i, reason: 'erases logs and history, which removes the record of what happened on the computer' },

  // ---- danger: core system ----
  { level: 'danger', test: /(>|\btee\b(\s+-a)?)\s*\/etc\/(passwd|shadow|sudoers|group|fstab)\b|\b(rm|mv)\b.*\/etc\/(passwd|shadow|sudoers|fstab)\b/, reason: 'overwrites a core system file. A mistake here can lock you out or stop the system from booting' },
  { level: 'danger', test: /\breg(\.exe)?\s+delete\s+["']?HK(LM|EY_LOCAL_MACHINE|CR|EY_CLASSES_ROOT)/i, reason: 'deletes system-wide registry settings, which can break Windows or programs' },
  { level: 'danger', test: /\bbcdedit\b.*\/(delete|set|deletevalue)\b/i, reason: 'changes how Windows boots. A mistake can stop the computer from starting' },
  { level: 'danger', test: /\bkill\s+(-\w+\s+)*-1\b|\bkill\s+(-\w+\s+)*1\s*$|\bkillall5\b|\b(taskkill|Stop-Process)\b.*\b(csrss|lsass|wininit|winlogon|smss|services|svchost)(\.exe)?\b/i, reason: 'stops a core system process, which crashes or logs out the whole computer' },
  { level: 'danger', test: /\bsudo\s+(rm|mv)\b.*\s\/(etc|usr|bin|sbin|boot|lib\w*)\//, reason: 'deletes or moves files inside the system folders Linux needs to run' },

  // ---- caution: normal changes ----
  { level: 'caution', test: /\bsudo\b/, reason: 'runs with administrator (root) rights, so nothing will stop a mistake' },
  { level: 'caution', test: /(^|[\s;&|(])(rm|rmdir|unlink)\s/, reason: 'deletes files. Linux has no recycle bin' },
  { level: 'caution', test: /(^|[\s;&|])(del|erase|rd)\s/i, reason: 'deletes files, skipping the recycle bin' },
  { level: 'caution', test: /\bRemove-Item\b/i, reason: 'deletes files, skipping the recycle bin' },
  { level: 'caution', test: /(^|[\s;&|])(mv|cp)\s.*\/(etc|usr|bin|boot|var)\//, reason: 'changes system files' },
  { level: 'caution', test: /\b(chmod|chown|chgrp|icacls|takeown|attrib)\b/i, reason: 'changes who can read or change files' },
  {
    level: 'caution',
    test: /\b(apt|apt-get|dnf|yum|pacman|zypper|snap|flatpak|pip3?|pipx|uv|npm|yarn|pnpm|brew|winget|choco|scoop|go|cargo|gem)\s+(-\S+\s+)*(tool\s+)?(install|remove|purge|upgrade|update|uninstall|autoremove|dist-upgrade|full-upgrade|-S|-R)\b/i,
    reason: 'installs, updates or removes software'
  },
  { level: 'caution', test: /\bsystemctl\s+(start|stop|restart|reload|enable|disable|mask|kill)\b/, reason: 'starts, stops or changes system services' },
  { level: 'caution', test: /\bservice\s+\S+\s+(start|stop|restart)\b/, reason: 'starts or stops a system service' },
  { level: 'caution', test: /\bsc(\.exe)?\s+(config|delete|stop|start|create)\b/i, reason: 'changes Windows services' },
  { level: 'caution', test: /\b(kill|killall|pkill|taskkill|xkill)\b/i, reason: 'stops running programs, and unsaved work in them is lost' },
  { level: 'caution', test: /\b(iptables|ip6tables|nft|firewall-cmd)\b/, reason: 'changes firewall rules' },
  { level: 'caution', test: /\bufw\s+(allow|deny|reject|enable|delete|reset|limit)\b/, reason: 'changes firewall rules' },
  { level: 'caution', test: /\bnetsh\b.*\b(set|add|delete|reset)\b/i, reason: 'changes network settings' },
  { level: 'caution', test: /\bip\s+(link|addr|address|route)\s+(set|add|del|delete|flush|change|replace)\b/, reason: 'changes network settings, and can drop your connection' },
  { level: 'caution', test: /\bifconfig\s+\S+\s+(up|down|\d)/, reason: 'changes network settings, and can drop your connection' },
  { level: 'caution', test: /\bnmcli\b.*\b(modify|down|up|delete|add)\b/, reason: 'changes network settings, and can drop your connection' },
  { level: 'caution', test: /\breg(\.exe)?\s+(add|delete|import|load|unload)\b/i, reason: 'edits the Windows registry' },
  {
    // Read-only verbs (Get-, Test-, Format-Table, Clear-Host...) are intentionally not listed.
    level: 'caution',
    test: /\b(Set|New|Remove|Stop|Restart|Disable|Enable|Clear(?!-Host\b)|Install|Uninstall|Rename|Move|Add|Reset|Suspend|Unregister|Register)-[A-Z][A-Za-z]+/,
    reason: 'changes system settings (PowerShell)'
  },
  { level: 'caution', test: /\b(shutdown|reboot|poweroff|halt|Restart-Computer|Stop-Computer)\b/i, reason: 'restarts or shuts down the computer. Save your work first' },
  { level: 'caution', test: /(^|[\s;&|])(passwd|useradd|userdel|usermod|groupadd|groupdel|visudo|net\s+user|net\s+localgroup)\b/i, reason: 'changes user accounts or passwords' },
  { level: 'caution', test: /\bcrontab\s+-e\b|\bschtasks\b.*\/(create|delete|change)\b/i, reason: 'changes scheduled tasks' },
  { level: 'caution', test: /\bsed\s+(-\w*\s+)*-i/, reason: 'edits a file in place, with no backup unless you add one' },
  { level: 'caution', test: /(>|\btee\b(\s+-a)?)\s*\/(etc|boot|usr)\//, reason: 'writes to system files' },
  { level: 'caution', test: /\|\s*(sudo\s+)?(ba|z)?sh\b/, reason: 'runs the output of another command as a script' },
  { level: 'caution', test: /\b(iex|Invoke-Expression)\b/i, reason: 'runs text as code' },
  { level: 'caution', test: /\bgit\s+(reset\s+--hard|push\s+(-f|--force)|checkout\s+--\s|restore\s)/, reason: 'throws away or overwrites changes you haven\'t saved in git' }
]

export interface SafetyReport {
  level: SafetyLevel
  /** Most serious first. Each reads as "This command …". */
  danger: string[]
  caution: string[]
  /** Checked safer alternatives, when known. */
  safer: string[]
}

/** Some rules get very slow on huge lines, so a long line is checked in overlapping pieces of this size. */
const PIECE = 4000

function pieces(line: string): string[] {
  if (line.length <= PIECE) return [line]
  const out: string[] = []
  // Long runs of spaces could push the dangerous part of a command out of view.
  const text = line.replace(/\s+/g, ' ')
  for (let at = 0; at === 0 || at + PIECE / 2 < text.length; at += PIECE / 2) out.push(text.slice(at, at + PIECE))
  return out
}

export function checkCommand(code: string): SafetyReport {
  const danger = new Set<string>()
  const caution = new Set<string>()
  const safer = new Set<string>()
  for (const rawLine of code.split('\n')) {
    // Strip prompt signs people paste along ("$ ", "PS C:\> ", "# " for root on Linux).
    const line = rawLine.trim().replace(/^(PS [^>]*>|\$|#(?=\s*(sudo|rm|dd|apt|chmod)\b))\s*/, '')
    if (!line || line.startsWith('#') || /^(REM|::)\s/i.test(line)) continue
    const parts = pieces(line)
    for (const rule of RULES) {
      const { test } = rule
      const hit = parts.some((part) => (typeof test === 'function' ? test(part) : test.test(part)))
      if (!hit) continue
      ;(rule.level === 'danger' ? danger : caution).add(rule.reason)
      if (rule.safer) safer.add(rule.safer)
    }
  }
  // A danger reason already says the worst; the matching caution reasons are noise next to it.
  if (danger.size) for (const c of [...caution]) if (/deletes files|system files|who can read/.test(c)) caution.delete(c)
  return { level: danger.size ? 'danger' : caution.size ? 'caution' : 'safe', danger: [...danger], caution: [...caution], safer: [...safer] }
}

// Words that start a command line, used to find commands inside a normal chat message.
const COMMAND_START =
  /^\s*(\$|#|PS [^>]*>|>)?\s*(sudo|su|rm|rmdir|dd|mkfs\S*|wipefs|fdisk|parted|chmod|chown|curl|wget|iwr|irm|iex|(Get|Set|New|Remove|Stop|Start|Restart|Test|Invoke|Add|Clear|Enable|Disable|Install|Uninstall|Resolve|Select|Where|Sort|Format)-\w+|del|erase|rd|format|reg|bcdedit|netsh|ufw|iptables|systemctl|service|apt|apt-get|dnf|yum|pacman|pip3?|pipx|npm|kill|killall|pkill|taskkill|git|mv|cp|crontab|diskpart|wevtutil|history|powershell|pwsh|bash|sh|:\s*\(\)|echo|cat|sed|tee|shutdown|reboot|net|sc|schtasks|base64|setenforce|useradd|userdel|passwd|truncate|shred)\b/i

/** Commands inside a chat message: code blocks, `inline code`, and lines that start like a command. */
export function commandsIn(text: string): string[] {
  const found: string[] = []
  let rest = ''
  let at = 0
  for (;;) {
    const open = text.indexOf('```', at)
    const body = open < 0 ? -1 : text.indexOf('\n', open)
    const close = body < 0 ? -1 : text.indexOf('```', body)
    if (close < 0) break
    found.push(text.slice(body + 1, close))
    rest += `${text.slice(at, open)}\n`
    at = close + 3
  }
  rest += text.slice(at)
  for (const m of rest.matchAll(/`([^`\n]{3,300})`/g)) found.push(m[1])
  rest = rest.replace(/`[^`\n]*`/g, ' ')
  // A command can also follow a question on the same line: "is this safe? sudo rm -rf /".
  for (const line of rest.split('\n')) {
    if (line.length >= 400) continue
    const parts = line.split(/(?<=[?:])\s+/)
    const at = parts.findIndex((p) => COMMAND_START.test(p))
    if (at >= 0) found.push(parts.slice(at).join(' '))
  }
  return found
}

/** Safety of every command found in a chat message. */
export function checkMessage(text: string): SafetyReport & { commands: string[] } {
  const commands = commandsIn(text)
  const report = checkCommand(commands.join('\n'))
  return { ...report, commands }
}
