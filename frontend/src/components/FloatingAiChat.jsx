import React, { useState, useRef, useEffect } from 'react'
import {
  HiOutlinePaperAirplane,
  HiOutlineSparkles,
  HiOutlineXMark,
  HiOutlineDocumentArrowUp,
  HiOutlineCheckCircle,
  HiOutlineXCircle,
  HiOutlinePencilSquare,
  HiOutlineChatBubbleLeftRight,
  HiOutlineArrowPath,
  HiOutlineArrowsPointingOut,
} from 'react-icons/hi2'
import { useAuth } from '../context/AuthContext'
import { useNavigate } from 'react-router-dom'

const QUICK_PROMPTS = [
  { emoji: '📊', text: 'What was my revenue last month?' },
  { emoji: '📋', text: 'Show overdue invoices' },
  { emoji: '🔮', text: 'Forecast next 3 months expenses' },
  { emoji: '📄', text: 'Create an invoice for $500' },
]

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8080'

const WELCOME_MESSAGE = {
  id: 'welcome',
  role: 'assistant',
  text: "Hi! I'm your AI Accounting Assistant. I can help create invoices, manage expenses, analyze finances, and forecast trends.\n\nHow can I help you today?",
}

function formatMarkdown(text) {
  if (!text) return ''
  return text
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code style="background:#E5E7EB;padding:1px 5px;border-radius:4px;font-size:12px">$1</code>')
    .replace(/^[\*•\-]\s+(.*)$/gm, '<div style="padding-left:12px;margin:4px 0">• $1</div>')
    .replace(/\n/g, '<br/>')
}

function parseUserMessage(rawText) {
  if (!rawText) return { fileName: null, text: '' }
  const match = rawText.match(/^\[(?:Uploaded|Attached)(?: file)?:\s*([^\]]+)\]\n?([\s\S]*)$/)
  if (match) {
    return { fileName: match[1].trim(), text: (match[2] || '').trim() }
  }
  return { fileName: null, text: rawText }
}

/* ─── Confirmation Card ────────────────────────────────────────────────────── */

function ConfirmationCard({ action, onConfirm, onCancel, onModify }) {
  if (!action) return null
  return (
    <div className="mx-1 my-2 overflow-hidden rounded-2xl border border-[#0F766E]/20 bg-gradient-to-b from-[#F0FDF4] to-white shadow-sm">
      <div className="flex items-center gap-2 bg-[#0F766E]/5 px-4 py-2.5 border-b border-[#0F766E]/10">
        <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#0F766E]/10">
          <HiOutlineSparkles className="h-3.5 w-3.5 text-[#0F766E]" />
        </div>
        <span className="text-[12px] font-bold text-[#0F766E] tracking-wide uppercase">Proposed Action</span>
      </div>
      <div className="px-4 py-3">
        <p className="text-[13px] font-semibold text-[#111827] leading-snug">{action.summary}</p>
        {action.line_items?.length > 0 && (
          <div className="mt-3 space-y-1.5 rounded-xl bg-[#F9FAFB] p-3 border border-[#E5E7EB]">
            {action.line_items.map((item, i) => (
              <div key={i} className="flex justify-between text-[12px] text-[#374151] items-start mb-1.5 last:mb-0">
                <div className="flex flex-col mr-3">
                  <span className="truncate">{item.description} {item.account_name && <span className="text-[#9CA3AF] text-[11px] ml-1">({item.account_name})</span>}</span>
                  {(item.quantity != null && item.unit_price != null && item.quantity !== 1 && item.unit_price !== 0) && (
                    <span className="text-[#6B7280] text-[11px]">{item.quantity} × ${item.unit_price.toFixed(2)}</span>
                  )}
                </div>
                <span className="font-semibold shrink-0 tabular-nums mt-0.5">${(item.amount || 0).toFixed(2)}</span>
              </div>
            ))}
            <div className="border-t border-[#E5E7EB] pt-2 mt-2 flex justify-between text-[13px] font-bold text-[#111827]">
              <span>Total</span>
              <span className="tabular-nums">${(action.total_amount || 0).toFixed(2)}</span>
            </div>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2 mt-3">
          <button
            disabled={action.status === 'completed' || action.status === 'cancelled'}
            onClick={onConfirm}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0F766E] px-3 py-2.5 text-[12px] font-bold text-white transition-all ${action.status === 'completed' || action.status === 'cancelled' ? 'opacity-50 cursor-not-allowed' : 'shadow-sm shadow-[#0F766E]/20 hover:bg-[#0d6d66] active:scale-[0.98]'}`}
          >
            <HiOutlineCheckCircle className="h-4 w-4" /> {action.status === 'completed' ? 'Saved' : 'Confirm'}
          </button>
          <button
            disabled={action.status === 'completed' || action.status === 'cancelled'}
            onClick={onCancel}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-white border border-[#FEE2E2] px-3 py-2.5 text-[12px] font-bold text-[#DC2626] transition-all ${action.status === 'completed' || action.status === 'cancelled' ? 'opacity-50 cursor-not-allowed' : 'shadow-sm hover:bg-[#FEF2F2] active:scale-[0.98]'}`}
          >
            <HiOutlineXCircle className="h-4 w-4" /> {action.status === 'cancelled' ? 'Cancelled' : 'Cancel'}
          </button>
          <button
            disabled={action.status === 'completed' || action.status === 'cancelled'}
            onClick={() => onModify('chat')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-white border border-[#E5E7EB] px-3 py-2.5 text-[12px] font-bold text-[#374151] transition-all ${action.status === 'completed' || action.status === 'cancelled' ? 'opacity-50 cursor-not-allowed' : 'shadow-sm hover:bg-[#F9FAFB] active:scale-[0.98]'}`}
          >
            <HiOutlineChatBubbleLeftRight className="h-4 w-4" /> Modify via Chat
          </button>
          <button
            disabled={action.status === 'completed' || action.status === 'cancelled'}
            onClick={() => onModify('manual')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-white border border-[#E5E7EB] px-3 py-2.5 text-[12px] font-bold text-[#374151] transition-all ${action.status === 'completed' || action.status === 'cancelled' ? 'opacity-50 cursor-not-allowed' : 'shadow-sm hover:bg-[#F9FAFB] active:scale-[0.98]'}`}
          >
            <HiOutlinePencilSquare className="h-4 w-4" /> Modify Manually
          </button>
        </div>
      </div>
    </div>
  )
}

/* ─── Main Component ───────────────────────────────────────────────────────── */

export default function FloatingAiChat() {
  const { me, getFreshToken } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState([WELCOME_MESSAGE])
  const [isLoading, setIsLoading] = useState(false)
  const companyId = me?.company?.id || me?.companyId || 1

  // Ephemeral across page refreshes: starts as null on load/refresh,
  // and creates a new thread when the user first engages with the chat.
  const [threadId, setThreadId] = useState(null)
  const [pendingAction, setPendingAction] = useState(null)
  const [selectedFile, setSelectedFile] = useState(null)

  const listRef = useRef(null)
  const fileInputRef = useRef(null)
  const inputRef = useRef(null)
  const isSendingRef = useRef(false)
  const threadIdRef = useRef(null)

  // Reset to a fresh thread if company changes and scrub any legacy localStorage keys
  useEffect(() => {
    localStorage.removeItem(`floating_conv_id_${companyId}`)
    localStorage.removeItem(`floating_thread_id_${companyId}`)
    sessionStorage.removeItem(`floating_pending_action_${companyId}`)
    threadIdRef.current = null
    setThreadId(null)
    setPendingAction(null)
    setMessages([WELCOME_MESSAGE])
  }, [companyId])

  useEffect(() => {
    if (!open) return
    function onKey(e) { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    setTimeout(() => inputRef.current?.focus(), 100)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  useEffect(() => {
    if (!open || !listRef.current) return
    listRef.current.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [open, messages, isLoading])

  async function send(text) {
    if (isSendingRef.current || isLoading) return
    const trimmed = (text ?? input).trim()
    const fileToSend = selectedFile
    if (!trimmed && !fileToSend) return

    isSendingRef.current = true
    setIsLoading(true)
    setInput('')
    setSelectedFile(null)
    if (fileInputRef.current) fileInputRef.current.value = ''

    const freshToken = await getFreshToken()
    if (!freshToken) {
      isSendingRef.current = false
      setIsLoading(false)
      setInput(trimmed)
      setSelectedFile(fileToSend)
      return
    }
    const userText = fileToSend
      ? (trimmed ? `[Uploaded: ${fileToSend.name}]\n${trimmed}` : `[Uploaded: ${fileToSend.name}]`)
      : trimmed
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', text: userText, fileName: fileToSend?.name || null },
    ])

    if (pendingAction && (pendingAction.status === 'completed' || pendingAction.status === 'cancelled')) {
      setPendingAction(null)
    }

    let activeThreadId = threadIdRef.current || threadId
    try {
      if (!activeThreadId) {
        const threadRes = await fetch(`${API_BASE}/api/threads`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${freshToken}` },
          body: JSON.stringify({ title: 'New Chat' }),
        })
        if (threadRes.ok) {
          const created = await threadRes.json()
          if (created?.id) {
            activeThreadId = created.id
            threadIdRef.current = activeThreadId
            setThreadId(activeThreadId)
          }
        }
      }

      if (activeThreadId) {
        sessionStorage.setItem(`pending_in_flight_${activeThreadId}`, userText)
      }

      const formData = new FormData()
      formData.append('message', userText)
      formData.append('company_id', companyId.toString())
      formData.append('auth_token', freshToken)
      if (activeThreadId) formData.append('thread_id', activeThreadId)
      if (fileToSend) formData.append('file', fileToSend)

      const res = await fetch(`${API_BASE}/api/agent/chat`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${freshToken}`, 'X-Company-Id': String(companyId) },
        body: formData,
      })
      const data = await res.json()

      if (data.thread_id && data.thread_id !== activeThreadId) {
        activeThreadId = data.thread_id
        threadIdRef.current = data.thread_id
        setThreadId(data.thread_id)
      }
      setMessages((prev) => [...prev, { id: `a-${Date.now()}`, role: 'assistant', text: data.response || 'I processed your request.' }])
      if (data.requires_confirmation && data.proposed_action) {
        setPendingAction(data.proposed_action)
        const resolvedTid = data.thread_id || activeThreadId
        if (resolvedTid) {
          sessionStorage.setItem(`pending_action_${resolvedTid}`, JSON.stringify(data.proposed_action))
        }
      }
    } catch (err) {
      setMessages((prev) => [...prev, { id: `e-${Date.now()}`, role: 'assistant', text: `Sorry, an error occurred: ${err.message}` }])
    } finally {
      if (activeThreadId) {
        sessionStorage.removeItem(`pending_in_flight_${activeThreadId}`)
      }
      setIsLoading(false)
      isSendingRef.current = false
    }
  }

  async function handleConfirm() {
    if (!threadId) return
    const freshToken = await getFreshToken()
    setIsLoading(true)
    setPendingAction((prev) => {
      if (!prev) return prev
      const updated = { ...prev, status: 'completed' }
      sessionStorage.setItem(`pending_action_${threadId}`, JSON.stringify(updated))
      return updated
    })

    try {
      const res = await fetch(`${API_BASE}/api/agent/confirm/${threadId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${freshToken}` },
        body: JSON.stringify({ action: 'confirm' }),
      })
      const data = await res.json()
      setMessages((prev) => [...prev, { id: `a-${Date.now()}`, role: 'assistant', text: data.response || 'Action confirmed.' }])
    } catch (err) {
      setMessages((prev) => [...prev, { id: `e-${Date.now()}`, role: 'assistant', text: `Error: ${err.message}` }])
    } finally {
      setIsLoading(false)
    }
  }

  async function handleCancel() {
    if (!threadId) return
    const freshToken = await getFreshToken()
    setIsLoading(true)
    setPendingAction((prev) => {
      if (!prev) return prev
      const updated = { ...prev, status: 'cancelled' }
      sessionStorage.setItem(`pending_action_${threadId}`, JSON.stringify(updated))
      return updated
    })

    try {
      const res = await fetch(`${API_BASE}/api/agent/cancel/${threadId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${freshToken}` },
      })
      const data = await res.json()
      setMessages((prev) => [...prev, { id: `a-${Date.now()}`, role: 'assistant', text: data.response || 'Action cancelled.' }])
    } catch {
      setMessages((prev) => [...prev, { id: `a-${Date.now()}`, role: 'assistant', text: 'Action cancelled.' }])
    } finally {
      setIsLoading(false)
    }
  }

  function handleModify(mode) {
    if (mode === 'manual') {
      const summary = (pendingAction?.summary || '').toLowerCase()
      const type = pendingAction?.action_type || ''
      if (summary.includes('invoice') || type.includes('invoice')) {
        navigate('/invoice/new', { state: { prefill: pendingAction } })
      } else if (summary.includes('bill') || type.includes('bill')) {
        navigate('/bill/new', { state: { prefill: pendingAction } })
      } else {
        navigate('/invoice/new', { state: { prefill: pendingAction } })
      }
      setOpen(false)
    } else {
      setInput('I want to modify: ')
      setTimeout(() => inputRef.current?.focus(), 50)
    }
  }

  function handleNewChat() {
    setMessages([WELCOME_MESSAGE])
    threadIdRef.current = null
    setThreadId(null)
    setPendingAction(null)
    setInput('')
  }

  return (
    <>
      {/* ── Floating Action Button — hidden when drawer is open ───────────── */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`fixed bottom-6 right-6 z-[80] group flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-[#0F766E] to-[#14B8A6] text-white shadow-xl shadow-[#0F766E]/30 transition-all duration-300 hover:scale-110 hover:shadow-2xl hover:shadow-[#0F766E]/40 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0F766E]/30 ${open ? 'scale-0 opacity-0 pointer-events-none' : 'scale-100 opacity-100'
          }`}
        title="Open AI assistant"
      >
        <HiOutlineSparkles className="h-6 w-6 transition-transform duration-300 group-hover:rotate-12" />
        <span className="absolute inset-0 rounded-full animate-ping bg-[#0F766E]/20 pointer-events-none" style={{ animationDuration: '3s' }} />
      </button>

      {/* ── Chat Drawer Backdrop ────────────────────────────────────────── */}
      <div
        className={`fixed inset-0 z-[90] bg-[#111827]/20 backdrop-blur-sm transition-opacity duration-300 ${open ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
          }`}
        onClick={() => setOpen(false)}
      />

      {/* ── Chat Drawer ──────────────────────────────────────────────────── */}
      <div
        id="ai-chat-panel"
        role="dialog"
        aria-label="AI accounting assistant"
        className={`fixed top-0 right-0 bottom-0 z-[100] flex w-[420px] max-w-full flex-col overflow-hidden bg-white shadow-2xl ring-1 ring-black/[0.05] transition-transform duration-300 ease-in-out ${open ? 'translate-x-0' : 'translate-x-full'
          }`}
      >
        {/* ── Header ──────────────────────────────────────────────────── */}
        <div className="relative shrink-0 overflow-hidden shadow-sm z-10">
          <div className="absolute inset-0 bg-gradient-to-br from-[#0F766E] via-[#0d6d66] to-[#14B8A6]" />
          <div className="absolute -top-6 -right-6 h-24 w-24 rounded-full bg-white/[0.08]" />
          <div className="absolute -bottom-4 -left-4 h-16 w-16 rounded-full bg-white/[0.06]" />

          <div className="relative flex items-center justify-between px-5 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/20 backdrop-blur-md ring-1 ring-white/30 shadow-inner">
                <HiOutlineSparkles className="h-5 w-5 text-white" />
              </div>
              <div>
                <h3 className="text-[16px] font-bold text-white tracking-tight">AI Assistant</h3>
                <div className="flex items-center gap-1.5 mt-0.5" />
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  const targetThreadId = threadIdRef.current || threadId
                  setOpen(false)
                  navigate(targetThreadId ? `/chats?thread=${targetThreadId}` : '/chats')
                }}
                className="rounded-lg p-2 text-white/70 hover:bg-white/20 hover:text-white transition-all active:scale-95"
                title="Maximise in Chats"
                aria-label="Maximise chat"
              >
                <HiOutlineArrowsPointingOut className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={handleNewChat}
                className="rounded-lg p-2 text-white/70 hover:bg-white/20 hover:text-white transition-all active:scale-95"
                title="New conversation"
              >
                <HiOutlineArrowPath className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-2 text-white/70 hover:bg-white/20 hover:text-white transition-all active:scale-95"
                aria-label="Close chat"
              >
                <HiOutlineXMark className="h-6 w-6" />
              </button>
            </div>
          </div>
        </div>

        {/* ── Messages ────────────────────────────────────────────────── */}
        <div
          ref={listRef}
          className="flex-1 overflow-y-auto bg-[#FAFBFC] px-5 py-5"
          style={{ backgroundImage: 'radial-gradient(circle at 50% 0%, rgba(15,118,110,0.03) 0%, transparent 50%)' }}
        >
          <div className="space-y-4">
            {messages.map((m) => {
              if (m.role === 'user') {
                const parsed = parseUserMessage(m.text)
                const attachedFile = m.fileName || parsed.fileName
                const displayText = parsed.text
                return (
                  <div key={m.id} className="flex justify-end animate-[fadeSlideUp_0.25s_ease-out]">
                    <div className="max-w-[85%] rounded-2xl rounded-br-lg bg-gradient-to-br from-[#0F766E] to-[#0d6d66] px-4 py-3 text-[14px] font-medium text-white shadow-md shadow-[#0F766E]/20">
                      {attachedFile && (
                        <div className={`flex items-center gap-2 rounded-xl bg-white/15 px-3 py-2 text-[12px] font-semibold text-white ring-1 ring-white/20 ${displayText ? 'mb-2' : ''}`}>
                          <HiOutlineDocumentArrowUp className="h-4 w-4 shrink-0" />
                          <span className="truncate">{attachedFile}</span>
                        </div>
                      )}
                      {displayText && <div className="whitespace-pre-wrap">{displayText}</div>}
                    </div>
                  </div>
                )
              }
              return (
                <div key={m.id} className="flex justify-start gap-3 animate-[fadeSlideUp_0.25s_ease-out]">
                  <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0F766E]/10 to-[#14B8A6]/10 ring-1 ring-[#0F766E]/20 shadow-sm">
                    <HiOutlineSparkles className="h-4 w-4 text-[#0F766E]" />
                  </div>
                  <div className="max-w-[85%] rounded-2xl rounded-bl-lg bg-white px-4 py-3 text-[14px] leading-relaxed text-[#374151] shadow-sm ring-1 ring-black/[0.06]">
                    <div dangerouslySetInnerHTML={{ __html: formatMarkdown(m.text) }} />
                  </div>
                </div>
              )
            })}

            {/* Quick prompts */}
            {messages.length === 1 && (
              <div className="grid grid-cols-2 gap-3 pt-3">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q.text}
                    type="button"
                    onClick={() => send(q.text)}
                    className="flex flex-col items-start gap-2 rounded-2xl border border-[#E5E7EB] bg-white p-4 text-left text-[13px] font-medium text-[#374151] shadow-sm ring-1 ring-black/[0.02] hover:border-[#0F766E]/40 hover:bg-[#F0FDF4] hover:text-[#0F766E] hover:shadow-md active:scale-[0.98] transition-all duration-200"
                  >
                    <span className="text-[20px] leading-none bg-[#F9FAFB] p-2 rounded-xl border border-[#E5E7EB]">{q.emoji}</span>
                    <span className="leading-snug mt-1">{q.text}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Typing indicator */}
            {isLoading && (
              <div className="flex justify-start gap-3 animate-[fadeSlideUp_0.2s_ease-out]">
                <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0F766E]/10 to-[#14B8A6]/10 ring-1 ring-[#0F766E]/20 shadow-sm">
                  <HiOutlineSparkles className="h-4 w-4 text-[#0F766E] animate-spin" style={{ animationDuration: '2s' }} />
                </div>
                <div className="rounded-2xl rounded-bl-lg bg-white px-4 py-3 shadow-sm ring-1 ring-black/[0.06] flex items-center gap-1.5 h-[46px]">
                  <span className="w-1.5 h-1.5 bg-[#0F766E]/50 rounded-full animate-bounce" style={{ animationDelay: '0ms', animationDuration: '1s' }} />
                  <span className="w-1.5 h-1.5 bg-[#0F766E]/50 rounded-full animate-bounce" style={{ animationDelay: '200ms', animationDuration: '1s' }} />
                  <span className="w-1.5 h-1.5 bg-[#0F766E]/50 rounded-full animate-bounce" style={{ animationDelay: '400ms', animationDuration: '1s' }} />
                </div>
              </div>
            )}

            {pendingAction && (
              <ConfirmationCard
                action={pendingAction}
                onConfirm={handleConfirm}
                onCancel={handleCancel}
                onModify={handleModify}
              />
            )}
          </div>
        </div>

        {/* ── File preview bar ─────────────────────────────────────────── */}
        {selectedFile && (
          <div className="flex items-center gap-3 border-t border-[#E5E7EB] bg-[#F9FAFB] px-5 py-3 shadow-inner">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0F766E]/10 ring-1 ring-[#0F766E]/20">
              <HiOutlineDocumentArrowUp className="h-5 w-5 text-[#0F766E]" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="truncate text-[13px] font-bold text-[#374151]">{selectedFile.name}</p>
              <p className="text-[11px] font-medium text-[#6B7280]">File attached</p>
            </div>
            <button
              onClick={() => setSelectedFile(null)}
              className="rounded-xl p-2 text-[#9CA3AF] hover:bg-[#E5E7EB] hover:text-[#111827] transition-colors"
            >
              <HiOutlineXMark className="h-5 w-5" />
            </button>
          </div>
        )}

        {/* ── Input bar ────────────────────────────────────────────────── */}
        <div className="shrink-0 border-t border-[#E5E7EB] bg-white px-5 py-4 z-10 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.02)]">
          <div className="flex items-end gap-2.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,.pdf"
              className="hidden"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mb-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#6B7280] bg-[#F3F4F6] hover:bg-[#E5E7EB] hover:text-[#0F766E] transition-colors"
              title="Upload invoice image or PDF"
            >
              <HiOutlineDocumentArrowUp className="h-5 w-5" />
            </button>
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  if (!isLoading) send()
                }
              }}
              placeholder="Message AI Assistant…"
              rows={1}
              className="min-h-[46px] max-h-[140px] flex-1 resize-none rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-4 py-3 text-[14px] text-[#111827] placeholder-[#9CA3AF] focus:border-[#0F766E] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#0F766E]/10 transition-all shadow-inner"
            />
            <button
              type="button"
              onClick={() => send()}
              disabled={isLoading || (!input.trim() && !selectedFile)}
              className="mb-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0F766E] text-white shadow-md shadow-[#0F766E]/25 hover:bg-[#0d6d66] hover:shadow-lg hover:-translate-y-0.5 disabled:opacity-40 disabled:shadow-none disabled:hover:translate-y-0 active:scale-95 transition-all"
              aria-label="Send message"
            >
              <HiOutlinePaperAirplane className="h-5 w-5 -ml-0.5" />
            </button>
          </div>
          <p className="mt-3 text-center text-[11px] font-medium text-[#9CA3AF]" />
        </div>
      </div>

      {/* ── CSS animations ──────────────────────────────────────────────── */}
      <style>{`
        @keyframes fadeSlideUp {
          from { opacity: 0; transform: translateY(12px); }
          to   { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </>
  )
}
