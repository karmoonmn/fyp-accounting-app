import React, { useEffect, useState } from 'react'
import { HiOutlineExclamationTriangle, HiOutlineXMark } from 'react-icons/hi2'

const QUICK_REASONS = ['Duplicate entry', 'Wrong amount', 'Wrong customer/vendor', 'Cancelled']

export default function VoidConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  title,
  subtitle,
  hasPayments = false,
  loading = false,
  error = '',
}) {
  const [reason, setReason] = useState('')

  useEffect(() => {
    if (isOpen) {
      setReason('')
    }
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return
    function onKey(e) {
      if (e.key === 'Escape' && !loading) onClose?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isOpen, loading, onClose])

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/35 backdrop-blur-[1px]"
        onMouseDown={() => !loading && onClose?.()}
        aria-hidden
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="void-modal-title"
        className="relative w-full max-w-md overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-[#F3F4F6] px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600">
              <HiOutlineExclamationTriangle className="h-5 w-5" />
            </div>
            <div>
              <h3 id="void-modal-title" className="text-[16px] font-bold text-[#111827]">
                {title}
              </h3>
              {subtitle && (
                <p className="mt-0.5 text-[12px] font-medium text-[#6B7280]">{subtitle}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#9CA3AF] transition-colors hover:bg-[#F3F4F6] hover:text-[#111827] disabled:opacity-40"
            aria-label="Close"
          >
            <HiOutlineXMark className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            onConfirm(reason.trim() || null)
          }}
          className="space-y-4 px-6 py-5"
        >
          {hasPayments && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-amber-800">
              <span className="font-semibold">Linked payments detected:</span> Voiding will also
              void/unlink those payments and create reversing journal entries.
            </div>
          )}

          <p className="text-[13px] leading-relaxed text-[#4B5563]">
            This will mark the document as <span className="font-semibold text-[#111827]">Voided</span>{' '}
            and generate a reversing journal entry to negate its financial impact while preserving
            audit history.{' '}
            <span className="font-semibold text-red-600">
              This action is permanent and cannot be undone.
            </span>
          </p>

          <div>
            <label
              htmlFor="void-reason-input"
              className="mb-1.5 block text-[12px] font-semibold text-[#374151]"
            >
              Void reason <span className="font-normal text-[#9CA3AF]">(optional)</span>
            </label>
            <textarea
              id="void-reason-input"
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              disabled={loading}
              placeholder="e.g. Duplicate entry, wrong amount, cancelled order..."
              className="w-full resize-none rounded-xl border border-[#D1D5DB] bg-[#F9FAFB] px-3.5 py-2.5 text-[13px] text-[#111827] placeholder-[#9CA3AF] transition-colors focus:border-red-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-500/20 disabled:opacity-60"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {QUICK_REASONS.map((qr) => (
                <button
                  key={qr}
                  type="button"
                  disabled={loading}
                  onClick={() => setReason(qr)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    reason === qr
                      ? 'border-red-200 bg-red-50 text-red-700'
                      : 'border-[#E5E7EB] bg-[#F9FAFB] text-[#6B7280] hover:bg-[#F3F4F6]'
                  }`}
                >
                  {qr}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[12.5px] font-medium text-red-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={loading}
              onClick={onClose}
              className="rounded-xl border border-[#E5E7EB] bg-white px-4 py-2 text-[13px] font-semibold text-[#374151] transition-colors hover:bg-[#F9FAFB] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="rounded-xl bg-red-600 px-4 py-2 text-[13px] font-semibold text-white shadow-sm transition-colors hover:bg-red-700 disabled:opacity-60"
            >
              {loading ? 'Voiding...' : 'Confirm Void'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
