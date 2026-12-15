import type { TargetOS } from '@shared/types'

// Checked facts about tools beginners ask about most. Small local models often guess
// (for example "Nmap needs the internet"), so when a message names one of these tools,
// its facts are added to the prompt and the model is told not to contradict them.
// Kept short on purpose: every word here costs reading time on a slow PC.

type Platform = 'windows' | 'debian' | 'kali' | 'macos'

interface ToolFact {
  name: string
  /** How people refer to it. Matched as whole words, case-insensitive. */
  match: RegExp
  what: string
  does: string[]
  how: string
  install: Partial<Record<Platform, string>>
  /** Command-line tools installed from a download: how to check it works afterwards. */
  check?: string
  /** A safe first command that only looks, on the user's own machine. */
  firstTry?: Partial<Record<'windows' | 'unix', string>>
  note: string
}

const LAB = 'Only use it on your own devices or a practice lab (TryHackMe, Hack The Box).'

const FACTS: ToolFact[] = [
  {
    name: 'Nmap',
    match: /\bn-?map\b|\bzenmap\b/i,
    what: 'A free network scanner. It finds which devices are on a network and which ports (numbered doors) are open on them.',
    does: ['Finds devices that are switched on', 'Lists open ports and the services behind them (-sV guesses versions)', 'Can guess the operating system (-O)'],
    how: 'It sends small network packets to each port and reads the replies: a reply means open, a reset means closed, silence often means a firewall.',
    install: { windows: 'Download the installer from nmap.org (it also installs Npcap).', debian: 'sudo apt install nmap', kali: 'Already installed.', macos: 'brew install nmap' },
    check: 'nmap --version',
    firstTry: { windows: 'nmap localhost', unix: 'nmap localhost' },
    note: `It does NOT need the internet: it works on your own computer or home network. Scanning networks you don't own can be illegal. Some scans (-sS, -O) need admin or root rights. ${LAB}`
  },
  {
    name: 'Wireshark',
    match: /\bwire\s?shark\b/i,
    what: 'A free program with windows and buttons that captures the network traffic on your computer and shows every packet.',
    does: ['Records packets going in and out of your network card', 'Shows each packet in readable parts', 'Filters what you see, for example: dns, http, ip.addr==192.168.1.1'],
    how: 'It copies every packet that passes through your network card, then decodes it so you can read who talked to whom and what was sent.',
    install: { windows: 'Download the installer from wireshark.org (it includes Npcap).', debian: 'sudo apt install wireshark', kali: 'Already installed.', macos: 'brew install --cask wireshark' },
    note: 'Only capture traffic on networks you own. Captures can contain passwords and private data, so keep them private.'
  },
  {
    name: 'tcpdump',
    match: /\btcpdump\b/i,
    what: 'A command-line tool that captures network packets, like Wireshark without windows and buttons.',
    does: ['Captures packets on a network card', 'Filters by host, port or protocol', 'Saves captures to a .pcap file you can open in Wireshark (-w file.pcap)'],
    how: 'It listens on a network card and prints a short line for each packet that matches your filter.',
    install: { windows: 'Not available on Windows. Use Wireshark instead.', debian: 'sudo apt install tcpdump', kali: 'Already installed.', macos: 'Already installed.' },
    firstTry: { unix: 'sudo tcpdump -i any -c 10' },
    note: 'It needs root rights (sudo). Only capture traffic on networks you own.'
  },
  {
    name: 'Netcat',
    match: /\bnet\s?cat\b|\bncat\b|\bnc\s+-/i,
    what: 'A small tool that opens a raw network connection, so you can send and receive text over TCP or UDP. Its command is nc (ncat is the Nmap version).',
    does: ['Checks whether a port is open (nc -zv host port)', 'Sends text or files between two computers', 'Listens on a port to test a connection (nc -l)'],
    how: 'It connects to (or listens on) one port and passes whatever you type straight through the connection.',
    install: { windows: 'Install Nmap from nmap.org: it includes ncat.', debian: 'sudo apt install netcat-openbsd', kali: 'Already installed.', macos: 'Already installed (nc).' },
    check: 'ncat --version',
    firstTry: { unix: 'nc -zv 127.0.0.1 22' },
    note: `Some antivirus tools flag it, because attackers use it too. ${LAB}`
  },
  {
    name: 'Metasploit',
    match: /\bmeta\s?sploit\b|\bmsfconsole\b|\bmsfvenom\b/i,
    what: 'A framework for testing security holes. It has thousands of ready-made modules that try known weaknesses against a target. You start it with msfconsole.',
    does: ['Exploits: modules that use a known security hole', 'Payloads: the code that runs if the exploit works', 'Auxiliary modules: scanners and helpers'],
    how: 'You pick a module, set the target with "set RHOSTS", choose a payload, then type "run". It sends the attack and opens a session if it works.',
    check: 'msfconsole',
    install: { windows: 'Use the installer from Rapid7 (your antivirus may block it).', debian: 'Use the official installer from metasploit.com.', kali: 'Already installed.', macos: 'Use the official installer from metasploit.com.' },
    note: `It really attacks systems. Practice only on lab machines made for it, like Metasploitable. ${LAB}`
  },
  {
    name: 'Burp Suite',
    match: /\bburp(\s?suite)?\b/i,
    what: 'A tool by PortSwigger for testing websites. The Community edition is free.',
    does: ['Intercepts the requests your browser sends', 'Lets you change a request and send it again (Repeater)', 'Shows the full history of a site visit'],
    how: 'It sits between your browser and the website as a proxy, so every request passes through Burp first and you can read or change it.',
    install: { windows: 'Download from portswigger.net.', debian: 'Download from portswigger.net.', kali: 'Already installed.', macos: 'Download from portswigger.net.' },
    note: `Only test websites you own or have permission to test. Free practice: PortSwigger Web Security Academy.`
  },
  {
    name: 'Hydra',
    match: /\bthc-?hydra\b|\bhydra\b/i,
    what: 'A password-guessing tool. It tries many usernames and passwords against a login, such as SSH, FTP or a web login form.',
    does: ['Tries passwords from a list (wordlist) one after another', 'Works with many login types: ssh, ftp, rdp, web forms', 'Runs several guesses at the same time (-t)'],
    how: 'It logs in over the network again and again with each password from your list, and reports the one that works.',
    install: { windows: 'Not easily available on Windows. Use Kali Linux in a virtual machine.', debian: 'sudo apt install hydra', kali: 'Already installed.', macos: 'brew install hydra' },
    note: `It does not "find" or steal passwords: it only guesses from a list. Many services lock accounts after a few wrong tries. Using it on accounts you don't own is illegal. ${LAB}`
  },
  {
    name: 'John the Ripper',
    match: /\bjohn\s*the\s*ripper\b|\bjtr\b|\bjohn\b(?=.{0,40}\b(hash|crack|password|wordlist)\w*)/i,
    what: 'An offline password cracker. It works on password hashes (scrambled passwords), not on live logins. Its command is john.',
    does: ['Guesses the password behind a hash', 'Uses wordlists and rules (like adding numbers)', 'Detects many hash types by itself'],
    how: 'It turns each guess into a hash and compares it with the hash you have. When they match, it has found the password.',
    check: 'john',
    install: { windows: 'Download from openwall.com/john.', debian: 'sudo apt install john', kali: 'Already installed.', macos: 'brew install john' },
    note: `Only crack hashes you own, or files from a practice lab. ${LAB}`
  },
  {
    name: 'Hashcat',
    match: /\bhash\s?cat\b/i,
    what: 'A very fast offline password cracker that uses your graphics card. It works on password hashes, not live logins.',
    does: ['Cracks many hash types (pick one with -m)', 'Dictionary attack with a wordlist (-a 0)', 'Mask attack that tries patterns, like 4 digits (-a 3)'],
    how: 'It hashes millions of guesses per second on the graphics card and compares each one with your hash.',
    check: 'hashcat --version',
    install: { windows: 'Download from hashcat.net.', debian: 'sudo apt install hashcat', kali: 'Already installed.', macos: 'brew install hashcat' },
    note: `It works best with a strong graphics card. Only crack hashes you own. ${LAB}`
  },
  {
    name: 'sqlmap',
    match: /\bsql\s?map\b/i,
    what: 'A tool that finds and uses SQL injection holes in websites, where a site mixes user input into its database commands.',
    does: ['Tests web page inputs for SQL injection', 'Shows which database is used', 'Can read data from a vulnerable database'],
    how: 'It sends many specially crafted inputs to the site and watches how the answers change, to learn whether the database runs them.',
    install: { windows: 'pip install sqlmap (needs Python).', debian: 'sudo apt install sqlmap', kali: 'Already installed.', macos: 'brew install sqlmap' },
    note: `It really attacks websites. Only use it on your own test sites, like DVWA. ${LAB}`
  },
  {
    name: 'Gobuster',
    match: /\bgo\s?buster\b/i,
    what: 'A tool that finds hidden folders and pages on a website (or subdomains) by trying names from a wordlist.',
    does: ['Finds hidden web folders and files (dir mode)', 'Finds subdomains (dns mode)', 'Runs many tries at once, so it is fast'],
    how: 'It asks the web server for each name in the wordlist and reports the ones that exist.',
    install: { windows: 'go install github.com/OJ/gobuster/v3@latest (needs Go).', debian: 'sudo apt install gobuster', kali: 'sudo apt install gobuster', macos: 'brew install gobuster' },
    note: `It sends thousands of requests, so the site owner will notice. ${LAB}`
  },
  {
    name: 'ffuf',
    match: /\bffuf\b/i,
    what: 'A fast web fuzzer. It tries words from a list in the spot marked FUZZ in a web address, to find hidden pages or values.',
    does: ['Finds hidden folders and files', 'Tests web inputs with many values', 'Filters results by status code or size'],
    how: 'It puts each word from the list where FUZZ is, sends the request, and shows the answers that look different.',
    install: { windows: 'go install github.com/ffuf/ffuf/v2@latest (needs Go).', debian: 'sudo apt install ffuf', kali: 'sudo apt install ffuf', macos: 'brew install ffuf' },
    note: `It sends many requests quickly. ${LAB}`
  },
  {
    name: 'Nikto',
    match: /\bnikto\b/i,
    what: 'A web server scanner that looks for known problems, like old software, risky files and bad settings.',
    does: ['Checks for thousands of known risky files and programs', 'Finds outdated server software', 'Reports missing security settings'],
    how: 'It sends a long list of known test requests to the web server and reports the answers that show a problem.',
    install: { windows: 'Not easily available on Windows. Use Kali Linux in a virtual machine.', debian: 'sudo apt install nikto', kali: 'Already installed.', macos: 'brew install nikto' },
    note: `It is very noisy: the site owner will see the scan. ${LAB}`
  },
  {
    name: 'Aircrack-ng',
    match: /\baircrack(-ng)?\b|\bairmon-ng\b|\bairodump-ng\b|\baireplay-ng\b/i,
    what: 'A set of tools for testing Wi-Fi security.',
    does: ['airmon-ng puts the Wi-Fi card in monitor mode', 'airodump-ng captures Wi-Fi traffic and handshakes', 'aircrack-ng tries passwords against a captured handshake'],
    how: 'It records the "handshake" a device makes when it joins a network, then tests passwords from a wordlist against it offline.',
    install: { windows: 'Not practical on Windows. Use Kali Linux.', debian: 'sudo apt install aircrack-ng', kali: 'Already installed.' },
    note: 'It needs a Wi-Fi adapter that supports monitor mode (many built-in laptop cards do not, and it does not work inside most virtual machines without a USB adapter). Testing Wi-Fi you do not own is illegal.'
  },
  {
    name: 'Sherlock',
    match: /\bsherlock\b/i,
    what: 'A tool that searches for a username across hundreds of websites and social networks.',
    does: ['Checks one username on many sites at once', 'Lists the profile links it finds', 'Saves results to a file'],
    how: 'It opens the profile address for that username on each site and checks whether a real page comes back.',
    install: { windows: 'pipx install sherlock-project', debian: 'pipx install sherlock-project', kali: 'sudo apt install sherlock', macos: 'pipx install sherlock-project' },
    note: 'The package is called sherlock-project ("pip install sherlock" is a different program). A match only means the name exists, not that it is the same person. Respect people\'s privacy.'
  },
  {
    name: 'Subfinder',
    match: /\bsub\s?finder\b/i,
    what: 'A tool by ProjectDiscovery that finds the subdomains of a website, like mail.example.com.',
    does: ['Collects subdomains from public sources', 'Works quietly: it does not touch the target itself', 'Saves results to a file (-o)'],
    how: 'It asks public sources (certificate logs, search engines, DNS databases) which subdomains they know for that domain.',
    install: { windows: 'go install -v github.com/projectdiscovery/subfinder/v2/cmd/subfinder@latest (needs Go).', debian: 'go install -v github.com/projectdiscovery/subfinder/v2/cmd/subfinder@latest (needs Go).', kali: 'sudo apt install subfinder', macos: 'brew install subfinder' },
    note: 'It needs the internet. Some sources give better results with a free API key in its config file.'
  },
  {
    name: 'WPScan',
    match: /\bwp\s?scan\b/i,
    what: 'A scanner for WordPress websites.',
    does: ['Finds the WordPress version, plugins and themes', 'Lists known security holes in them', 'Finds user names'],
    how: 'It reads the website\'s pages and files to see what is installed, then compares that with a database of known problems.',
    install: { windows: 'Not easily available on Windows. Use Kali Linux in a virtual machine.', debian: 'gem install wpscan (needs Ruby).', kali: 'Already installed.', macos: 'brew install wpscan' },
    note: `Security-hole details need a free API token from wpscan.com. ${LAB}`
  },
  {
    name: 'SSH',
    match: /\bssh\b|\bopenssh\b|\bputty\b/i,
    what: 'A safe way to log in to another computer over the network and type commands on it. Everything is encrypted.',
    does: ['Opens a remote terminal: ssh user@address', 'Copies files (scp)', 'Logs in with keys instead of passwords (ssh-keygen)'],
    how: 'Your computer connects to the other computer on port 22, they agree on encryption keys, then you log in.',
    install: { windows: 'Already installed on Windows 10 and 11 (the ssh command).', debian: 'Client already installed. Server: sudo apt install openssh-server', kali: 'Already installed.', macos: 'Already installed.' },
    note: 'Never share your private key (the file without .pub). Only log in to computers you are allowed to use.'
  },
  {
    name: 'ping',
    match: /\bping\b/i,
    what: 'A basic command that checks whether another device answers on the network, and how long the answer takes.',
    does: ['Checks if a device or website is reachable', 'Shows the delay in milliseconds', 'Shows lost packets'],
    how: 'It sends small "echo request" packets (ICMP) and waits for "echo replies".',
    install: { windows: 'Already installed.', debian: 'Already installed.', kali: 'Already installed.', macos: 'Already installed.' },
    firstTry: { windows: 'ping 8.8.8.8', unix: 'ping -c 4 8.8.8.8' },
    note: 'On Windows it stops after 4 tries. On Linux and macOS it keeps going until you press Ctrl+C (or use -c 4). Some servers ignore ping on purpose, so no answer does not always mean it is down.'
  },
  {
    name: 'traceroute',
    match: /\btrace\s?route\b|\btracert\b/i,
    what: 'A command that shows each stop (router) your data passes on the way to a website.',
    does: ['Lists every router on the path', 'Shows the delay at each stop', 'Helps find where a connection breaks'],
    how: 'It sends packets that are allowed to pass 1 router, then 2, then 3, and so on. Each router that drops one sends back a message, which reveals it.',
    install: { windows: 'Already installed, but the command is tracert.', debian: 'sudo apt install traceroute', kali: 'Already installed.', macos: 'Already installed.' },
    firstTry: { windows: 'tracert 8.8.8.8', unix: 'traceroute 8.8.8.8' },
    note: 'Stars (* * *) mean that router did not answer. That is often normal.'
  },
  {
    name: 'DNS lookup (nslookup / dig)',
    match: /\bnslookup\b|\bdig\s+(@|-|command\b|[\w-]+\.[a-z]{2,})|\bdns\s+lookup\b/i,
    what: 'Commands that ask a DNS server which IP address belongs to a name like google.com.',
    does: ['Turns a website name into its IP address', 'Shows mail (MX) and other DNS records', 'Helps check whether DNS is the problem'],
    how: 'They send the name to a DNS server, like a phone book, and print the number it gives back.',
    install: { windows: 'nslookup is already installed (dig is not).', debian: 'sudo apt install dnsutils (for dig; nslookup comes with it)', kali: 'Already installed.', macos: 'Already installed.' },
    firstTry: { windows: 'nslookup google.com', unix: 'dig google.com' },
    note: 'If ping 8.8.8.8 works but nslookup google.com fails, the problem is DNS.'
  },
  {
    name: 'netstat / ss',
    match: /\bnetstat\b|\bss\s+-\w|\bnetstat\b/i,
    what: 'Commands that list the network connections and open ports on your own computer.',
    does: ['Shows which ports are listening', 'Shows active connections', 'Shows which program owns each one'],
    how: 'They read the list of connections the operating system keeps.',
    install: { windows: 'netstat is already installed.', debian: 'ss is already installed.', kali: 'Already installed.', macos: 'netstat is already installed.' },
    firstTry: { windows: 'netstat -ano', unix: 'ss -tulpn' },
    note: 'On Windows the last column is the PID; find the program with: tasklist /fi "PID eq 1234". On Linux, run ss with sudo to see program names.'
  }
]

function platform(os: TargetOS): Platform | null {
  if (os === 'windows') return 'windows'
  if (os === 'kali') return 'kali'
  if (os === 'macos') return 'macos'
  if (os === 'ubuntu' || os === 'linux') return 'debian'
  return null
}

/** Tools named in the text, most recently mentioned first. */
export function findTools(texts: string[]): ToolFact[] {
  const found: ToolFact[] = []
  for (const text of texts) {
    for (const fact of FACTS) if (fact.match.test(text) && !found.includes(fact)) found.push(fact)
    if (found.length > 0) break // the newest message that names a tool decides
  }
  return found.slice(0, 2)
}

function describe(fact: ToolFact, os: TargetOS): string {
  const p = platform(os)
  const install = p ? fact.install[p] : undefined
  const tryIt = fact.firstTry?.[os === 'windows' ? 'windows' : 'unix']
  return [
    `${fact.name}: ${fact.what}`,
    `Can do: ${fact.does.join('; ')}.`,
    `How it works: ${fact.how}`,
    install ? `Install on ${os === 'kali' ? 'Kali' : p === 'debian' ? 'Ubuntu/Debian' : p === 'macos' ? 'macOS' : 'Windows'}: ${install}` : '',
    tryIt && os !== 'unknown' ? `Safe first command: ${tryIt}` : '',
    `Important: ${fact.note}`
  ]
    .filter(Boolean)
    .join('\n')
}

const COMMAND = /^(sudo |brew |pipx? |go |gem |npm |winget |choco )/
const OS_NAME: Record<Platform, string> = { windows: 'Windows', debian: 'Ubuntu / Debian', kali: 'Kali Linux', macos: 'macOS' }

/**
 * "How do I install Nmap?" has one right answer that Zero already knows, so it answers
 * instantly itself instead of letting the model guess (small models invent install steps).
 * Returns null when Zero doesn't know the answer for sure; then the AI answers as usual.
 */
export function installReply(text: string, userTexts: string[], os: TargetOS): string | null {
  // Only a plain install question. "Nmap gives an error after install" is a problem to fix, so the AI handles it.
  const asks = /^\s*(hi|hey|ok|please|so)?[\s,]*((how|where)\s+(do|can|should|to)\s+(i\s+|we\s+)?|i\s+want\s+to\s+|can\s+you\s+(help\s+me\s+)?|help\s+me\s+|steps\s+to\s+)?(install|download|set\s?up|get)\b/i
  if (!asks.test(text) || /\b(error|fail\w*|not\s+work\w*|doesn'?t|don'?t|can'?t|cannot|won'?t|problem|issue|after|already|uninstall|update)\b/i.test(text) || text.length > 160) return null
  // The tool must be named now, or the message must say "it"/"this" right after a tool was named.
  const named = findTools([text])
  const tool = named[0] ?? (/\b(it|this|that|the tool)\b/i.test(text) ? findTools(userTexts.slice(1, 3))[0] : undefined)
  if (!tool || named.length > 1) return null
  const p = platform(os)
  if (!p) return null // OS unknown: the AI asks for it first
  const how = tool.install[p]
  if (!how) return null
  const where = OS_NAME[p]
  const shell = os === 'windows' ? 'powershell' : 'bash'
  const fence = '```'

  if (/^already installed/i.test(how)) {
    const extra = how.replace(/^already installed\.?,?\s*/i, '')
    return `**${tool.name} is already installed on ${where}.** You don't need to install anything.${extra ? ` ${extra[0].toUpperCase()}${extra.slice(1)}` : ''}\n\n${tool.what}\n\nWhat would you like to do with it?`
  }
  if (/^not (easily )?(available|practical)/i.test(how)) {
    return `**${tool.name} doesn't run well on ${where}.**\n\nThe easiest way is to use **Kali Linux in a virtual machine** (a computer inside your computer). Kali already includes ${tool.name}.\n\n1. Install the free **VirtualBox** from virtualbox.org.\n2. Download the **Kali Linux VirtualBox image** from kali.org.\n3. Open it in VirtualBox and start Kali.\n\nSay "done" when Kali is running, and I'll help you with the next step.`
  }
  if (/already/i.test(how)) return null // partly installed: let the AI explain
  const command = how.replace(/\s*\(.*\)\.?$/, '').replace(/\.$/, '')
  const needs = /\((needs [^)]+)\)/i.exec(how)?.[1]
  if (COMMAND.test(how)) {
    return `> **Warning:** This installs new software on your computer. You can remove it again later.\n\nInstall ${tool.name} on ${where} with:\n\n${fence}${shell}\n${command}\n${fence}\n\n**What it does:** Downloads ${tool.name} and installs it.${needs ? `\n\n**Before you start:** this ${needs.replace(/^needs/i, 'needs')} to be installed first.` : ''}${command.startsWith('sudo') ? '\n\n**What you will see:** It asks for your password, then shows the download. Type Y and press Enter if it asks.' : ''}\n\nRun it and paste the result here, or say "done".`
  }
  return `**How to install ${tool.name} on ${where}:**\n\n1. ${how.replace(/\.$/, '')}.\n2. Open the file you downloaded and follow the installer (the default options are fine).\n3. ${tool.check ? `Open a new ${p === 'windows' ? 'PowerShell' : 'Terminal'} window and type \`${tool.check}\` to check it works.` : `Open ${tool.name} from ${p === 'windows' ? 'the Start menu' : 'your apps menu'}.`}\n\nSay "done" when it's installed, and I'll show you how to use it.`
}

/**
 * Checked facts for the tools in the conversation. `userTexts`: the user's messages, newest first,
 * so "how do I install it?" after "what is nmap?" still gets the Nmap facts.
 */
export function toolFactsFor(userTexts: string[], os: TargetOS): string {
  const tools = findTools(userTexts.slice(0, 4))
  if (tools.length === 0) return ''
  return `CHECKED FACTS (true; use them and never say anything that disagrees with them):\n${tools.map((t) => describe(t, os)).join('\n\n')}`
}
