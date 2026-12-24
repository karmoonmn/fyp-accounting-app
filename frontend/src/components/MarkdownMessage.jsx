import { useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import 'katex/dist/katex.min.css'
import ChatChart from './ChatChart'

function CodeBlock({ className, children, ...props }) {
  const [copied, setCopied] = useState(false)
  const text = String(children).replace(/\n$/, '')

  const handleCopy = () => {
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }).catch(() => {})
  }

  return (
    <div className="relative group my-2.5">
      <button
        type="button"
        onClick={handleCopy}
        className="absolute right-2.5 top-2 rounded-md bg-white/10 px-2 py-0.5 text-[11px] font-medium text-slate-200 opacity-0 group-hover:opacity-100 hover:bg-white/20 transition-all cursor-pointer"
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
      <code className={`block overflow-x-auto rounded-xl bg-[#111827] p-3.5 text-[12.5px] leading-relaxed text-[#F9FAFB] ${className || ''}`} {...props}>
        {children}
      </code>
    </div>
  )
}

/**
 * Renders assistant Markdown responses with GFM (tables, lists, headings),
 * KaTeX math (`$$...$$`), modern LLM typography, and optional tool-driven charts.
 */
export default function MarkdownMessage({ content, chart }) {
  if (!content && !chart) return null

  return (
    <div className="markdown-message space-y-2.5 text-[14px] leading-relaxed text-[#374151] [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
      {content && (
        <ReactMarkdown
          remarkPlugins={[remarkGfm, [remarkMath, { singleDollarTextMath: false }]]}
          rehypePlugins={[rehypeKatex]}
          components={{
            h1: ({ children }) => (
              <h1 className="mt-4 mb-2.5 text-[19px] font-bold tracking-tight text-[#111827] border-b border-[#E5E7EB] pb-1.5">
                {children}
              </h1>
            ),
            h2: ({ children }) => (
              <h2 className="mt-4 mb-1.5 text-[16.5px] font-bold tracking-tight text-[#111827]">
                {children}
              </h2>
            ),
            h3: ({ children }) => (
              <h3 className="mt-3 mb-1 text-[14.5px] font-semibold text-[#111827]">
                {children}
              </h3>
            ),
            h4: ({ children }) => (
              <h4 className="mt-2.5 mb-1 text-[13.5px] font-semibold text-[#374151]">
                {children}
              </h4>
            ),
            p: ({ children }) => <p className="my-1.5 leading-relaxed">{children}</p>,
            ul: ({ children }) => (
              <ul className="my-2 list-disc space-y-1.5 pl-5 marker:text-[#0F766E]">
                {children}
              </ul>
            ),
            ol: ({ children }) => (
              <ol className="my-2 list-decimal space-y-1.5 pl-5 marker:font-semibold marker:text-[#0F766E]">
                {children}
              </ol>
            ),
            li: ({ children }) => <li className="leading-relaxed">{children}</li>,
            strong: ({ children }) => (
              <strong className="font-semibold text-[#111827]">{children}</strong>
            ),
            blockquote: ({ children }) => (
              <blockquote className="my-2.5 border-l-4 border-[#0F766E] bg-[#F0FDF4]/80 px-3.5 py-2 text-[#1F2937] rounded-r-lg">
                {children}
              </blockquote>
            ),
            hr: () => <hr className="my-3.5 border-[#E5E7EB]" />,
            a: ({ href, children }) => (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#0F766E] underline decoration-[#0F766E]/40 hover:decoration-[#0F766E]"
              >
                {children}
              </a>
            ),
            code: ({ className, children, ...props }) => {
              const isBlock = Boolean(className)
              if (isBlock) {
                return <CodeBlock className={className} {...props}>{children}</CodeBlock>
              }
              return (
                <code className="rounded-md bg-[#F3F4F6] border border-[#E5E7EB] px-1.5 py-0.5 font-mono text-[12px] text-[#111827]" {...props}>
                  {children}
                </code>
              )
            },
            pre: ({ children }) => <pre className="my-2 overflow-x-auto">{children}</pre>,
            table: ({ children }) => (
              <div className="my-3 overflow-x-auto rounded-xl border border-[#E5E7EB] shadow-xs">
                <table className="w-full border-collapse text-left text-[13px] tabular-nums">
                  {children}
                </table>
              </div>
            ),
            thead: ({ children }) => (
              <thead className="bg-[#F9FAFB] text-[12px] font-semibold text-[#374151] border-b border-[#E5E7EB]">
                {children}
              </thead>
            ),
            tbody: ({ children }) => (
              <tbody className="divide-y divide-[#E5E7EB] bg-white">{children}</tbody>
            ),
            tr: ({ children }) => (
              <tr className="hover:bg-[#F9FAFB]/70 transition-colors">{children}</tr>
            ),
            th: ({ children }) => (
              <th className="px-3.5 py-2 font-semibold whitespace-nowrap">{children}</th>
            ),
            td: ({ children }) => (
              <td className="px-3.5 py-2 text-[#374151] whitespace-nowrap">{children}</td>
            ),
          }}
        >
          {content}
        </ReactMarkdown>
      )}
      {chart && <ChatChart chart={chart} />}
    </div>
  )
}
