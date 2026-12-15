import type { PublicSettings, RepoContext } from '@shared/types'
import { BlurText, LogoOrb, SpotlightCard } from './motion'
import { GithubIcon } from './icons'

// Short labels on the cards; the full question is what gets sent.
const EXAMPLES = [
  { label: 'Which app is using port 8080?', prompt: 'How do I find which process is using port 8080?' },
  { label: 'Wi-Fi connected, but no internet', prompt: "My Wi-Fi says connected but websites won't load." },
  { label: '"Permission denied" on Linux', prompt: 'I get "Permission denied" when running my script on Linux.' },
  { label: 'What is Nmap?', prompt: 'What is Nmap and how does it work?' }
]

const REPO_EXAMPLES = [
  { label: 'What does it do?', prompt: 'What does this project do? Explain it simply.' },
  { label: 'How does it work?', prompt: 'How does it work? Explain it simply.' },
  { label: 'How do I install it?', prompt: 'How do I install it? Guide me step by step.' },
  { label: 'Show me a first example', prompt: 'How do I use it? Show me a simple first example.' }
]

interface Props {
  settings: PublicSettings | null
  repo?: RepoContext
  onPick: (text: string) => void
  onOpenSettings: () => void
}

export default function EmptyState({ settings, repo, onPick, onOpenSettings }: Props) {
  const needsSetup = settings && !settings.ready
  const heading = 'mt-4 text-center font-display text-[32px] font-semibold leading-tight tracking-tight text-head'

  return (
    <div className="flex min-h-full flex-col items-center justify-center px-6 pb-10">
      <LogoOrb />

      {repo ? (
        <>
          <BlurText text={`Ask about ${repo.fullName.split('/')[1]}`} className={heading} />
          <p
            className="mt-2 flex max-w-xl animate-fade-up items-center gap-1.5 text-center text-sm text-fog-400"
            style={{ animationDelay: '300ms' }}
            title={repo.description || repo.fullName}
          >
            <GithubIcon width={14} height={14} className="shrink-0" />
            <span className="truncate">{repo.description || repo.fullName}</span>
          </p>
        </>
      ) : (
        <BlurText text="What are we working on today?" className={heading} />
      )}

      {needsSetup && (
        <button
          type="button"
          onClick={onOpenSettings}
          className="mt-5 rounded-lg border border-accent/40 bg-accent/10 px-4 py-2 text-sm text-accent-soft transition hover:bg-accent/20"
        >
          Finish setup: choose an AI model →
        </button>
      )}

      <div className="mt-8 grid w-full max-w-xl grid-cols-1 gap-2.5 sm:grid-cols-2">
        {(repo ? REPO_EXAMPLES : EXAMPLES).map((example, i) => (
          <SpotlightCard key={example.prompt} index={i} onClick={() => onPick(example.prompt)}>
            {example.label}
          </SpotlightCard>
        ))}
      </div>
    </div>
  )
}
