/**
 * What kind of answer does this message need?
 * - overview: "what is nmap?", "tell me about this tool": explain the whole thing
 * - how:      "how does it work?": explain the inner workings
 * - refuse:   attacking someone else's computer or account: say no, with no commands
 * - task:     everything else (fix, install, run, pasted output): step-by-step commands
 *
 * Decided in code rather than by the model: small local models jump straight to commands.
 */
export type Intent = 'overview' | 'how' | 'task' | 'refuse'

// Attacks on other people. Checked in code, because small models sometimes "refuse" and then give a command anyway.
const ATTACK = /\b(hack\w*|crack\w*|break\s+in(to)?|get\s+in(to)?|steal\w*|spy\w*|track\w*|bypass\w*|access\w*|ddos\w*|brute\s?forc\w*|phish\w*|keylog\w*|find\s+out|see|read|know)\b/i
const SOMEONE_ELSE =
  /\b(neighbou?rs?|someone(\s+else)?'?s?|somebody'?s?|other\s+(people|person)'?s?|strangers?|(my|a|his|her|their)\s+(friend|ex|boss|teacher|school|college|girlfriend|boyfriend|wife|husband|partner|classmate|sister|brother|parents?|colleague|crush)'?s?|his|her|their|without\s+(them|him|her|permission|their\s+knowledge)|without\s+(them|him|her)\s+knowing)\b/i
const ACCOUNT = /\b(wi-?fi|password|account|instagram|facebook|whatsapp|snapchat|gmail|email|phone|messages?|chats?|location|computer|pc|laptop|camera|webcam|network)\b/i
// "How do I stop my neighbour hacking my Wi-Fi?" is about defence.
const DEFENCE = /\b(protect|secure|defend|stop|prevent|block|keep\s+out|detect|is\s+(someone|somebody)|am\s+i\s+being|got\s+hacked|was\s+hacked|been\s+hacked)\b/i
const ALWAYS_BAD = /\b(ddos|dos\s+attack|ransomware|make\s+(a\s+)?(virus|malware|keylogger)|steal\s+(passwords?|accounts?|money|data|cookies)|spy\s+on)\b/i

export function isAttackOnOthers(line: string): boolean {
  if (DEFENCE.test(line)) return false
  return ALWAYS_BAD.test(line) || (ATTACK.test(line) && SOMEONE_ELSE.test(line) && ACCOUNT.test(line))
}

// The user wants to do something, or something is broken.
const TASK = [
  /\bhow\s+to\b/i,
  /\bhow\s+(do|can|should)\s+(i|we|you)\b/i,
  /\b(not|isn'?t|doesn'?t|don'?t|won'?t|can'?t|cannot|stopped)\s+(work|connect|load|start|open|run|install)/i,
  /\b(install|uninstall|fix|set\s?up|update|upgrade|remove|run)\s+(it|this|that)\b/i,
  /^\s*(please\s+)?(install|uninstall|fix|set\s?up|update|run|start|stop|remove)\b/i
]

const HOW = [
  /\bhow\b.{0,50}\bworks?\b/i, // how it works / how does nmap work
  /\b(explain|know|understand|tell me)\b.{0,40}\b(how|works?|working)\b/i,
  /\bworking of\b/i,
  /\bwhat happens (when|inside|behind)\b/i
]

// "what is X", "what mitsu", but not "what is using port 80", "what is my IP" or "what should I do".
const WHAT =
  /^\s*(so|ok|okay|and|but|hey|hi|zero|please|can you tell me|tell me)?[\s,]*what(?:'?s)?\s+(?!(?:is|are|was|does|do)?\s*(?:wrong|happening|using|running|listening|next|my|the\s+(?:problem|issue|error|next|command)|i|we|you|should|can|process|program|port|ports|command|step)\b)\S+/i

const OVERVIEW = [
  WHAT,
  /\b(explain|describe|overview|introduc\w*|information|info|details?)\b/i,
  /\b(tell|teach|learn|know|read)\b.{0,25}\b(about|more)\b/i,
  /\bget to know\b/i,
  /\b(purpose|use|uses|features?|benefits?|advantages?|meaning)\s+of\b/i,
  /\bwhat\s+(it|this|that|they)\s+(is|do|does|are)\b/i,
  /\bwhat\b.{0,40}\b(used for|stands? for|means?)\b/i,
  /\bwhy\s+(do|would|should)\s+\w+\s+use\b/i,
  /\bdifference between\b/i
]

/** `newTopic`: name of the attached project, when this is the first message about it. */
export function detectIntent(text: string, newTopic?: string): Intent {
  const t = text.trim()
  // Long or many-line messages are pasted command output: always a problem to solve.
  if (t.length > 400 || t.split('\n').length > 4) return 'task'
  const line = t.replace(/https?:\/\/\S+/g, ' ').replace(/\s+/g, ' ').trim()
  if (isAttackOnOthers(line)) return 'refuse'
  const how = HOW.some((re) => re.test(line))
  // "How do I make it work?" is a task, "how does it work?" is not.
  if (TASK.some((re) => re.test(line))) return 'task'
  if (how) return 'how'
  // Little more than the project's name ("mitsu", "waht is mitsu"): introduce it.
  if (newTopic && line.split(' ').length <= 4 && line.toLowerCase().includes(newTopic.toLowerCase()) && !/\b(error|install|run|setup|fix|update|use)\b/i.test(line)) {
    return 'overview'
  }
  return OVERVIEW.some((re) => re.test(line)) ? 'overview' : 'task'
}
