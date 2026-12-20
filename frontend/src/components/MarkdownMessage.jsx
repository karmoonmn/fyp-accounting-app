import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import 'katex/dist/katex.min.css'

/**
 * Renders assistant Markdown responses with GFM (tables, lists, headings)
 * and KaTeX math (`$$...$$`), while leaving single `$` currency amounts intact.
 */
export default function MarkdownMessage({ content }) {
  if (!content) return null

  return (
    <div className="markdown-message space-y-2.5 text-[14px] leading-relaxed text-[#374151] [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, [remarkMath, { singleDollarTextMath: false }]]}
        rehypePlugins={[rehypeKatex]}
        components={{
          h1: ({ children }) => (
            <h1 className="mt-4 mb-2 text-[17px] font-bold text-[#111827] border-b border-black/10 pb-1">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="mt-3.5 mb-1.5 text-[15.5px] font-bold text-[#111827]">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="mt-3 mb-1 text-[14px] font-bold text-[#111827]">
              {children}
            </h3>
          ),
          h4: ({ children }) => (
            <h4 className="mt-2.5 mb-1 text-[13.5px] font-semibold text-[#111827]">
              {children}
            </h4>
          ),
          p: ({ children }) => <p className="my-1.5 leading-relaxed">{children}</p>,
          ul: ({ children }) => (
            <ul className="my-1.5 list-disc space-y-1 pl-5 marker:text-[#0F766E]">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="my-1.5 list-decimal space-y-1 pl-5 marker:font-semibold marker:text-[#0F766E]">
              {children}
            </ol>
          ),
          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
          strong: ({ children }) => (
            <strong className="font-semibold text-[#111827]">{children}</strong>
          ),
          blockquote: ({ children }) => (
            <blockquote className="my-2 border-l-3 border-[#0F766E]/40 bg-[#F0FDF4]/60 pl-3 py-1 text-[#374151] italic rounded-r">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="my-3 border-black/10" />,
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
              return (
                <code className={`block overflow-x-auto rounded-lg bg-[#111827] p-3 text-[12.5px] text-[#F9FAFB] ${className}`} {...props}>
                  {children}
                </code>
              )
            }
            return (
              <code className="rounded bg-[#E5E7EB]/80 px-1.5 py-0.5 font-mono text-[12px] text-[#111827]" {...props}>
                {children}
              </code>
            )
          },
          pre: ({ children }) => <pre className="my-2 overflow-x-auto">{children}</pre>,
          table: ({ children }) => (
            <div className="my-2.5 overflow-x-auto rounded-xl border border-[#E5E7EB]">
              <table className="w-full border-collapse text-left text-[13px]">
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
            <th className="px-3 py-2 font-semibold whitespace-nowrap">{children}</th>
          ),
          td: ({ children }) => (
            <td className="px-3 py-2 text-[#374151] whitespace-nowrap">{children}</td>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  )
}
