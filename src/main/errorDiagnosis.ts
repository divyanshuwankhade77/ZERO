import type { TargetOS } from '@shared/types'

// Intelligent error diagnosis. When the user pastes an error, Zero recognises it in code,
// shows the diagnosis at once, and hands the AI the known causes (most likely first) and a
// safe command that checks the most likely one. Small local models often guess at errors;
// this keeps the answer grounded and fast.

type Shell = 'windows' | 'unix'

interface KnownError {
  id: string
  match: RegExp
  /** Short name of the problem. `$1` is replaced with the first captured group. */
  title: string
  meaning: string
  /** Most likely first. */
  causes: string[]
  /** A command that only looks, to confirm the most likely cause. `$1` = captured value. */
  check?: Partial<Record<Shell, string>>
  /** Extra advice from experience. */
  tip?: string
  /** Only on this kind of system. */
  only?: Shell
}

const KNOWN: KnownError[] = [
  {
    id: 'linux-cmd-on-windows',
    match: /(?:The term '|^'|\s')(sudo|apt|apt-get|grep|ifconfig|which|touch|nano|chmod|ip)' is not recognized/im,
    title: '"$1" is a Linux command, and this is Windows',
    meaning: 'You ran a Linux command in Windows PowerShell or Command Prompt. Windows has its own commands for the same job.',
    causes: ['The guide or tutorial you followed was written for Linux.'],
    tip: 'Windows equivalents: grep → Select-String, ifconfig/ip → ipconfig, which → Get-Command, touch → New-Item, sudo → open PowerShell as Administrator, apt → winget.',
    only: 'windows'
  },
  {
    id: 'not-found',
    match: /(?:bash|zsh|sh|fish)?:?\s*(?:line \d+:\s*)?([\w.+-]+): (?:command not found|not found)\b(?!:)|The term '([^']+)' is not recognized|'([^']+)' is not recognized as an internal or external command|command not found: ([\w.+-]+)/i,
    title: 'Command not found: $1',
    meaning: 'The terminal looked for a program called "$1" and could not find it.',
    causes: [
      'The program is not installed.',
      'A typo in the name (names are case-sensitive on Linux).',
      'It was installed just now, but this terminal was opened before. Close it and open a new one.',
      'It is installed in a folder that is not on the PATH (the list of folders the terminal searches).'
    ],
    check: { windows: 'Get-Command $1 -ErrorAction SilentlyContinue', unix: 'type $1' }
  },
  {
    id: 'exec-policy',
    match: /running scripts is disabled on this system|cannot be loaded because running scripts is disabled|PSSecurityException/i,
    title: 'PowerShell is blocking scripts',
    meaning: 'Windows has an "execution policy" that stops PowerShell scripts (.ps1 files) from running. It is on by default to protect you.',
    causes: ['The execution policy is "Restricted", the Windows default.'],
    check: { windows: 'Get-ExecutionPolicy -List' },
    tip: 'The usual fix is "Set-ExecutionPolicy -Scope CurrentUser RemoteSigned": it only affects your account and still blocks unsigned scripts from the internet. Avoid "Unrestricted" and "Bypass".',
    only: 'windows'
  },
  {
    id: 'ssh-hostkey-changed',
    match: /REMOTE HOST IDENTIFICATION HAS CHANGED|Host key verification failed/i,
    title: "The server's identity has changed",
    meaning: 'SSH remembers a fingerprint for every server. This server now shows a different one, so SSH stopped to protect you.',
    causes: [
      'The server was reinstalled or rebuilt (common with virtual machines and lab boxes).',
      'A different machine now uses that IP address.',
      'Rarely, someone is intercepting the connection (a "man-in-the-middle" attack).'
    ],
    tip: 'If you know the server was rebuilt, remove the old fingerprint with "ssh-keygen -R <host>" and connect again. If you are not sure, check with whoever runs the server first.'
  },
  {
    id: 'ssh-publickey',
    match: /Permission denied \((publickey[^)]*)\)/i,
    title: 'The SSH server rejected your login',
    meaning: 'The server only accepts key-based logins, and none of the keys you offered were accepted.',
    causes: [
      'Your public key is not in ~/.ssh/authorized_keys on the server.',
      'Wrong username (for example "ubuntu" or "kali" instead of "root").',
      'SSH is using a different key file than the one you set up (use -i path/to/key).',
      'The key file permissions are too open, so SSH ignores it (chmod 600 on the private key).'
    ],
    check: { windows: 'ssh -v user@host', unix: 'ssh -v user@host' },
    tip: 'In the -v output, look for "Offering public key" and "Authentications that can continue". They show which key was tried.'
  },
  {
    id: 'sudoers',
    match: /is not in the sudoers file|not allowed to run sudo/i,
    title: 'Your account is not allowed to use sudo',
    meaning: 'sudo only works for accounts an administrator has allowed. Yours is not on that list.',
    causes: ['The account is not in the "sudo" (Debian, Ubuntu, Kali) or "wheel" (Fedora, Arch) group.'],
    check: { unix: 'groups' },
    tip: 'An admin account can add you with "usermod -aG sudo <you>". Log out and back in afterwards.',
    only: 'unix'
  },
  {
    id: 'nmap-root',
    match: /requires root privileges|dnet: Failed to open device|pcap_open_live|failed to open device/i,
    title: 'This scan needs administrator rights',
    meaning: 'Some Nmap scans build raw network packets, which only an administrator (root) may do.',
    causes: [
      'You ran it as a normal user (Linux: add sudo; Windows: open the terminal as Administrator).',
      'On Windows, Npcap (the packet driver) is missing or was not installed with the Nmap installer.'
    ],
    check: { windows: 'Get-Service npcap', unix: 'id -u' },
    tip: 'A normal user can still run "nmap -sT target" (a full connect scan), which needs no special rights.'
  },
  {
    id: 'win-access-denied',
    match: /Access is denied|Access to the path .* is denied|UnauthorizedAccessException|error 5\b|0x80070005/i,
    title: 'Windows denied access',
    meaning: 'Your account is not allowed to do this, or something else is holding the file.',
    causes: [
      'The task needs administrator rights. Open PowerShell with "Run as administrator".',
      'Another program has the file open.',
      'Antivirus is blocking the action.'
    ],
    check: { windows: "([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole('Administrators')" },
    only: 'windows'
  },
  {
    id: 'docker-daemon',
    match: /Cannot connect to the Docker daemon|docker daemon is not running|error during connect.*docker|permission denied while trying to connect to the Docker daemon socket/i,
    title: 'Docker is not reachable',
    meaning: 'The docker command works, but it cannot talk to the Docker service that does the real work.',
    causes: [
      'Docker is not running (on Windows and macOS, start Docker Desktop).',
      'On Linux, your user is not in the "docker" group, so it needs sudo.'
    ],
    check: { windows: 'Get-Service *docker*', unix: 'systemctl status docker --no-pager' }
  },
  {
    id: 'permission-denied',
    match: /(?:([^\s:]+):\s*)?Permission denied|\bEACCES\b|Operation not permitted|\bEPERM\b/i,
    title: 'Permission denied',
    meaning: 'Linux checked who you are and what the file allows, and the answer was no.',
    causes: [
      'A script or program that is not marked as executable (needs chmod +x).',
      'The file or folder belongs to another user or to root.',
      'The action needs administrator rights (sudo).',
      'The disk is mounted with "noexec", common for USB drives and shared folders.'
    ],
    check: { unix: 'ls -l $1', windows: 'Get-Acl $1 | Format-List' },
    tip: 'Never fix this with "chmod 777" or by running everything with sudo. Give only the right that is missing.'
  },
  {
    id: 'port-in-use',
    match: /\bEADDRINUSE\b[^\n]*?:(\d{2,5})\b|address already in use[^\n]*?:(\d{2,5})\b|\bEADDRINUSE\b|address already in use|Only one usage of each socket address|port is already allocated|bind\(\) to [^ ]*:(\d+) failed|port (\d+) (?:is )?already in use/i,
    title: 'The port is already in use',
    meaning: 'A program tried to listen on a network port, but another program is already using it. Only one program can listen on a port at a time.',
    causes: [
      'An older copy of the same program is still running.',
      'A different program (another web server, Docker, Skype, IIS) uses that port.'
    ],
    check: { windows: 'Get-NetTCPConnection -LocalPort $1 -State Listen | Select-Object LocalPort, OwningProcess', unix: "sudo ss -ltnp 'sport = :$1'" },
    tip: 'OwningProcess is the PID (process ID), a number, not a name. Get-Process -Id <PID> shows the program name; on Linux, ss shows the name directly. You can also start your program on another port instead of stopping the one that is there.'
  },
  {
    id: 'conn-refused',
    match: /port (\d{2,5})[^\n]*Connection refused|\bECONNREFUSED\b|Connection refused|actively refused|connect to [\w.-]+ port (\d+).*refused/i,
    title: 'Connection refused',
    meaning: 'The computer was reached, but nothing is accepting connections on that port. The reply was an instant "no".',
    causes: [
      'The service (web server, database, SSH) is not running.',
      'It is running on a different port.',
      'It only listens on localhost (127.0.0.1), so other computers cannot reach it.',
      'A firewall is rejecting the connection.'
    ],
    check: { windows: 'Test-NetConnection localhost -Port $1', unix: 'ss -ltn' }
  },
  {
    id: 'timeout',
    match: /\bETIMEDOUT\b|Connection timed out|Operation timed out|timed out while waiting|Request timed out|connect: Network is unreachable|No route to host|Destination host unreachable/i,
    title: 'No answer from the other computer',
    meaning: 'Your data went out, but nothing came back in time. Unlike "connection refused", silence usually means something in between is dropping it.',
    causes: [
      'A firewall is silently dropping the traffic.',
      'The other computer is off, or the address is wrong.',
      'Your own network connection is down, or you have no route to that network.'
    ],
    check: { windows: 'Test-NetConnection 8.8.8.8', unix: 'ping -c 4 8.8.8.8' },
    tip: 'Test in steps: your router, then 8.8.8.8, then a website name. Where it first fails tells you where the problem is.'
  },
  {
    id: 'dns',
    match: /Could not resolve host|Name or service not known|Temporary failure in name resolution|\bENOTFOUND\b|getaddrinfo|No such host is known|DNS_PROBE|nodename nor servname|server can't find/i,
    title: 'The name could not be looked up (DNS)',
    meaning: 'Your computer could not turn the website name into an IP address. DNS is the internet\'s phone book, and the lookup failed.',
    causes: [
      'There is no internet connection at all.',
      'The DNS server set on your computer or router is not answering.',
      'A typo in the name.',
      'A VPN, proxy or firewall is blocking DNS.'
    ],
    check: { windows: 'Resolve-DnsName google.com', unix: 'getent hosts google.com' },
    tip: 'If ping 8.8.8.8 works but names do not, the problem is DNS, not your connection.'
  },
  {
    id: 'apipa',
    match: /\b169\.254\.\d{1,3}\.\d{1,3}\b/,
    title: 'No address from the router (169.254.x.x)',
    meaning: 'An address starting with 169.254 means your computer asked the router for an IP address (DHCP) and got no answer, so it made one up. With it, you cannot reach the internet.',
    causes: [
      'The cable or Wi-Fi connection is not really working.',
      'The router\'s DHCP service is stuck. Restarting the router often fixes it.',
      'A static IP setting or a bad network driver.'
    ],
    check: { windows: 'Get-NetIPConfiguration', unix: 'ip -4 addr' }
  },
  {
    id: 'tls',
    match: /certificate verify failed|CERT_[A-Z_]+|self[- ]signed certificate|unable to get local issuer certificate|SSL certificate problem|x509|ERR_CERT|SEC_ERROR/i,
    title: 'Certificate check failed (HTTPS/SSL)',
    meaning: 'The secure connection was stopped because the server\'s certificate (its ID card) could not be trusted.',
    causes: [
      "Your computer's date and time are wrong, so valid certificates look expired.",
      'Antivirus, a company proxy or a captive Wi-Fi portal is intercepting HTTPS.',
      'The server really uses a self-signed or expired certificate.',
      'Old root certificates on your system.'
    ],
    check: { windows: 'Get-Date', unix: 'date' },
    tip: 'Turning certificate checks off (curl -k, verify=False) hides the problem and removes your protection. Fix the cause instead.'
  },
  {
    id: 'disk-full',
    match: /No space left on device|\bENOSPC\b|not enough space on the disk|disk (is )?full/i,
    title: 'The disk is full',
    meaning: 'There is no free space left where the program tried to write.',
    causes: ['The disk or partition is full.', 'On Linux, it can also be a small separate partition such as /boot or /tmp.'],
    check: { windows: 'Get-PSDrive -PSProvider FileSystem', unix: 'df -h' }
  },
  {
    id: 'dpkg-lock',
    match: /Could not get lock|dpkg frontend lock|Unable to acquire the dpkg|\/var\/lib\/dpkg\/lock/i,
    title: 'Another installer is already running',
    meaning: 'Only one program may install software at a time. Something else holds the lock right now.',
    causes: ['Automatic updates are running in the background (common right after starting the computer).', 'Another terminal is running apt.', 'An earlier apt was interrupted.'],
    check: { unix: 'ps aux | grep -E "apt|dpkg" | grep -v grep' },
    tip: 'Wait a few minutes and try again. Never delete the lock files by hand: that can break the package database.',
    only: 'unix'
  },
  {
    id: 'dpkg-interrupted',
    match: /dpkg was interrupted/i,
    title: 'An earlier install was interrupted',
    meaning: 'A previous installation stopped halfway, so apt refuses to continue until it is finished.',
    causes: ['The computer was shut down or the terminal closed during an install.'],
    tip: 'The fix is the command the message gives: sudo dpkg --configure -a',
    only: 'unix'
  },
  {
    id: 'apt-no-package',
    match: /Unable to locate package ([\w.+-]+)|Package '?([\w.+-]+)'? has no installation candidate/i,
    title: 'apt cannot find the package "$1"',
    meaning: 'apt searched its list of available software and "$1" is not on it.',
    causes: [
      'The package list is out of date. Run "sudo apt update" first.',
      'The package has a different name (search for it).',
      'The software is not in your system\'s repositories and is installed another way (pipx, a download, GitHub).'
    ],
    check: { unix: 'apt-cache search $1' },
    only: 'unix'
  },
  {
    id: 'pip-externally-managed',
    match: /externally-managed-environment/i,
    title: 'pip is blocked from changing the system Python',
    meaning: 'Kali, Debian and Ubuntu protect the Python that the system itself needs, so "pip install" is refused there.',
    causes: ['You ran pip install outside a virtual environment.'],
    check: { unix: 'pipx --version' },
    tip: 'For command-line tools, use pipx (sudo apt install pipx, then pipx install <tool>). For a project, make a virtual environment: python3 -m venv .venv. Do not use --break-system-packages.',
    only: 'unix'
  },
  {
    id: 'python-module',
    match: /ModuleNotFoundError: No module named '([\w.]+)'|ImportError: No module named ([\w.]+)/i,
    title: 'Python is missing the module "$1"',
    meaning: 'The program needs a Python library called "$1", and the Python that ran it cannot find it.',
    causes: [
      'The library was never installed (often "pip install -r requirements.txt" was skipped).',
      'It was installed for a different Python, or the virtual environment is not active.',
      'The pip package has a different name from the module (for example: module "cv2" comes from package "opencv-python").'
    ],
    check: { windows: 'python -m pip show $1', unix: 'python3 -m pip show $1' }
  },
  {
    id: 'node-module',
    match: /Cannot find module '([^']+)'|MODULE_NOT_FOUND/i,
    title: 'Node.js cannot find "$1"',
    meaning: 'The program needs a package or file that is not there.',
    causes: ['"npm install" was not run in the project folder.', 'You are in the wrong folder.', 'A typo in a file path.'],
    check: { windows: 'Test-Path node_modules', unix: 'ls node_modules | head' }
  },
  {
    id: 'memory',
    match: /Out of memory|\bOOM\b|MemoryError|heap out of memory|Cannot allocate memory|^Killed$/im,
    title: 'The program ran out of memory',
    meaning: 'The program needed more RAM than was free, so it crashed or the system stopped it.',
    causes: ['Too many programs open at once.', 'The job is too big for this computer.', 'A memory leak in the program.'],
    check: { windows: 'Get-CimInstance Win32_OperatingSystem | Select-Object FreePhysicalMemory, TotalVisibleMemorySize', unix: 'free -h' }
  },
  {
    id: 'no-such-file',
    match: /No such file or directory|cannot find the (path|file) specified|Cannot find path|\bENOENT\b|FileNotFoundError/i,
    title: 'File or folder not found',
    meaning: 'The path you gave does not exist from where you are right now.',
    causes: [
      'You are in a different folder than you think.',
      'A typo, or wrong upper/lower case (Linux cares about case).',
      'A space in the path without quotes around it.',
      'On Linux, a script saved with Windows line endings can cause this for its first line.'
    ],
    check: { windows: 'Get-Location; Get-ChildItem', unix: 'pwd && ls -la' }
  },
  {
    id: 'git-not-repo',
    match: /not a git repository/i,
    title: 'This folder is not a Git project',
    meaning: 'Git commands only work inside a project that has a .git folder.',
    causes: ['You are in the wrong folder. cd into the project first.', 'The project was downloaded as a ZIP instead of cloned.'],
    check: { windows: 'Get-Location', unix: 'pwd' }
  },
  {
    id: 'git-auth',
    match: /Authentication failed for|Repository not found|could not read Username|Support for password authentication was removed/i,
    title: 'GitHub refused access',
    meaning: 'Git could not log in, or the repository does not exist at that address.',
    causes: [
      'A typo in the repository URL, or the repository is private.',
      'GitHub no longer accepts your account password. It needs a personal access token or an SSH key.'
    ],
    check: { windows: 'git remote -v', unix: 'git remote -v' }
  },
  {
    id: 'segfault',
    match: /Segmentation fault|SIGSEGV|core dumped/i,
    title: 'The program crashed (segmentation fault)',
    meaning: 'The program tried to use memory it was not allowed to touch, and the system stopped it. This is a bug or an incompatibility in the program, not something you typed wrong.',
    causes: ['A version mismatch between the program and its libraries.', 'A bug in the program.', 'Corrupted install. Reinstalling often helps.']
  },
  {
    id: 'http-status',
    match: /\b(?:HTTP\/[\d.]+\s+|status(?: code)?:?\s*|error:?\s*)(401|403|404|405|429|500|502|503|504)\b/i,
    title: 'The web server answered with error $1',
    meaning: 'The connection worked. The server itself refused or failed the request.',
    causes: [
      '401 = not logged in. 403 = logged in but not allowed. 404 = wrong address. 429 = too many requests, slow down.',
      '500 = the server crashed on the request. 502/504 = a server behind it is down or slow. 503 = overloaded or in maintenance.'
    ]
  },
  {
    id: 'syntax',
    match: /syntax error near unexpected token|unexpected EOF|ParserError|Unexpected token|SyntaxError: /i,
    title: 'The command or code has a syntax error',
    meaning: 'The terminal or interpreter could not understand how the line is written.',
    causes: [
      'A missing quote, bracket or bracket pair.',
      'A Linux (bash) command pasted into PowerShell, or the other way round.',
      'Special characters copied from a website (curly quotes “ ” instead of straight quotes ").'
    ]
  }
]

/** Text that looks like an error message or pasted error output. */
const GENERIC_ERROR =
  /(^|\n)\s*(error|fatal|E|ERR!?|failed|failure|exception|warning)\b\s*[:!]|\w+(Error|Exception):|Traceback \(most recent call last\)|exit (code|status) [1-9]|returned non-zero|\bfailed with\b|\bis not recognized\b/i

export interface Diagnosis {
  title: string
  /** For the AI: what is known about this error. */
  facts: string
  /** Shown to the user immediately, before the AI answers. */
  headline: string
}

function fill(text: string, value: string | undefined): string {
  return text.replace(/\$1/g, value ?? '<name>')
}

/** Guess the system from the error text itself, for users who haven't set it yet. */
export function osFromText(text: string): TargetOS | null {
  if (/┌──\(\w+㉿|kali/i.test(text)) return 'kali'
  if (/\bPS [A-Z]:\\|[A-Z]:\\(Users|Windows|Program)|is not recognized as (the name of a cmdlet|an internal or external)|\bAccess is denied\b|\.ps1\b|\bpowershell\b/i.test(text)) return 'windows'
  if (/\bbash:|\bzsh:|\/home\/\w+|\bsudo\b|\bapt(-get)?\b|\bdpkg\b|\/usr\/|\/etc\//.test(text)) return 'linux'
  return null
}

/** Find a known error in the user's message. Returns null when it doesn't look like an error. */
export function diagnose(text: string, os: TargetOS): Diagnosis | null {
  const shell: Shell = (os === 'unknown' ? osFromText(text) : os) === 'windows' ? 'windows' : 'unix'
  for (const known of KNOWN) {
    if (known.only && known.only !== shell) continue
    const m = known.match.exec(text)
    if (!m) continue
    const value = m.slice(1).find((g) => g !== undefined && g !== '')
    const title = fill(known.title, value)
    const check = known.check?.[shell]
    // A check that needs a captured name is useless without one.
    const usableCheck = check && (!check.includes('$1') || value) ? fill(check, value) : undefined
    const facts = [
      `KNOWN ERROR (checked by Zero): ${title}.`,
      `Meaning: ${fill(known.meaning, value)}`,
      `Possible causes, most likely first:\n${known.causes.map((c, i) => `${i + 1}. ${fill(c, value)}`).join('\n')}`,
      usableCheck ? `Command to check the most likely cause (it only looks): ${usableCheck}` : '',
      known.tip ? `Tip from experience: ${fill(known.tip, value)}` : ''
    ]
      .filter(Boolean)
      .join('\n')
    return { title, facts, headline: `**Diagnosis: ${title}.** ${fill(known.meaning, value)}` }
  }
  if (GENERIC_ERROR.test(text)) return { title: '', facts: '', headline: '' }
  return null
}
