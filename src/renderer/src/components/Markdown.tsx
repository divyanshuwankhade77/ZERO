import { Children, isValidElement, memo, type ReactElement, type ReactNode } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import CommandBlock from './CommandBlock'
import { WarningIcon } from './icons'
import { normalizeMarkdown } from '../lib/normalize'

function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isValidElement(node)) return textOf((node.props as { children?: ReactNode }).children)
  return ''
}

function isWarning(text: string): boolean {
  return /^\s*(⚠️\s*)?(warning|caution|danger)\s*:/i.test(text)
}

const components: Components = {
  // Fenced code blocks become command blocks with a copy button.
  pre({ children }) {
    const child = Children.toArray(children)[0] as ReactElement<{ className?: string; children?: ReactNode }> | undefined
    const className = child?.props?.className ?? ''
    const lang = /language-([\w+-]+)/.exec(className)?.[1] ?? ''
    const code = textOf(child?.props?.children).replace(/\n$/, '')
    return <CommandBlock lang={lang} code={code} />
  },
  code({ children, className }) {
    return <code className={className ? className : 'inline-code'}>{children}</code>
  },
  a({ href, children }) {
    return (
      <a href={href} target="_blank" rel="noreferrer noopener">
        {children}
      </a>
    )
  },
  // "> **Warning:** ..." becomes a red warning box.
  // (its first paragraph is rendered as the callout by the `p` handler below, so don't wrap twice).
  blockquote({ children }) {
    if (isWarning(textOf(children))) return <>{children}</>
    return <blockquote>{children}</blockquote>
  },
  // Models sometimes write "**Warning:** ..." without the ">", so style that the same way.
  p({ children }) {
    if (isWarning(textOf(children))) {
      return (
        <blockquote className="warning" role="alert">
          <WarningIcon width={17} height={17} className="warning-icon" aria-hidden />
          <p>{children}</p>
        </blockquote>
      )
    }
    return <p>{children}</p>
  },
  // Never load remote images inside the app.
  img({ alt }) {
    return <span className="text-fog-400">[image: {alt}]</span>
  }
}

function Markdown({ content, streaming = false }: { content: string; streaming?: boolean }) {
  return (
    // "streaming" shows a blinking cursor after the last line of text (see index.css).
    <div className={streaming ? 'markdown streaming' : 'markdown'}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {normalizeMarkdown(content)}
      </ReactMarkdown>
    </div>
  )
}

export default memo(Markdown)
