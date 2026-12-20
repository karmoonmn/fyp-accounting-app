import React, { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  HiOutlineArrowsUpDown,
  HiOutlineCheckCircle,
  HiOutlineChevronDown,
  HiOutlineExclamationCircle,
  HiOutlineMagnifyingGlass,
  HiOutlineReceiptPercent,
  HiOutlineBanknotes,
  HiOutlineClock,
  HiOutlineXMark,
  HiOutlineCalendarDays,
  HiOutlineFunnel,
} from 'react-icons/hi2'
import DashboardLayout from '../components/DashboardLayout'
import VoidConfirmModal from '../components/VoidConfirmModal'
import { useAuth } from '../context/AuthContext'
import { api } from '../api'

function formatMoney(n) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
  }).format(n)
}

const STATUS_OPTIONS = [
  { key: 'all', label: 'All' },
  { key: 'open', label: 'Open' },
  { key: 'partial', label: 'Partially Paid' },
  { key: 'paid', label: 'Paid' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'voided', label: 'Voided' },
]

const SORT_OPTIONS = [
  { key: 'date-desc', label: 'Date (Newest)' },
  { key: 'date-asc', label: 'Date (Oldest)' },
  { key: 'vendor-asc', label: 'Vendor (A-Z)' },
  { key: 'vendor-desc', label: 'Vendor (Z-A)' },
  { key: 'docNumber-asc', label: 'Bill No. (A-Z)' },
  { key: 'docNumber-desc', label: 'Bill No. (Z-A)' },
  { key: 'amount-desc', label: 'Amount (High-Low)' },
  { key: 'amount-asc', label: 'Amount (Low-High)' },
]

function StatusBadge({ status }) {
  if (status.kind === 'voided') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-gray-200/90 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-gray-700 ring-1 ring-gray-300">
        <HiOutlineXMark className="h-3.5 w-3.5" />
        {status.label}
      </span>
    )
  }
  if (status.kind === 'overdue') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1 text-[12px] font-semibold text-red-700 ring-1 ring-red-100">
        <HiOutlineExclamationCircle className="h-3.5 w-3.5" />
        {status.label}
      </span>
    )
  }
  if (status.kind === 'closed') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[12px] font-semibold text-emerald-700 ring-1 ring-emerald-100">
        <HiOutlineCheckCircle className="h-3.5 w-3.5" />
        {status.label}
      </span>
    )
  }
  if (status.kind === 'partial') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-[12px] font-semibold text-amber-700 ring-1 ring-amber-100">
        <HiOutlineClock className="h-3.5 w-3.5" />
        {status.label}
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-[12px] font-semibold text-blue-700 ring-1 ring-blue-100">
      {status.label}
    </span>
  )
}

export default function BillsList() {
  const navigate = useNavigate()
  const { me, meError, getFreshToken } = useAuth()
  const isAdmin = me?.role === 'ADMIN' || me?.role === 'SUPER_ADMIN'
  const [bills, setBills] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState(() => new Set())
  const [searchText, setSearchText] = useState('')
  const [selectedStatuses, setSelectedStatuses] = useState(() => new Set())
  const [showStatusMenu, setShowStatusMenu] = useState(false)
  const [sortBy, setSortBy] = useState('date-desc')
  const [showSortMenu, setShowSortMenu] = useState(false)
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [voidTarget, setVoidTarget] = useState(null)
  const [voidLoading, setVoidLoading] = useState(false)
  const [voidError, setVoidError] = useState('')

  useEffect(() => {
    if (!me || meError) return
    let cancelled = false
    ;(async () => {
      setLoading(true)
      try {
        const token = await getFreshToken()
        if (!token || cancelled) return
        const data = await api('/bill', { token })
        if (!cancelled) {
          setBills(data || [])
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not fetch bills')
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [me, meError, getFreshToken])

  function getBillStatus(bill) {
    if (bill.status === 'VOIDED') {
      return { kind: 'voided', label: 'Voided' }
    }
    const balance = Number.parseFloat(bill.balance) || 0
    const total = Number.parseFloat(bill.totalAmt) || 0
    if (bill.status === 'PAID' || (balance <= 0 && total > 0)) {
      return { kind: 'closed', label: 'Paid' }
    }
    // Use backend OVERDUE status directly
    if (bill.status === 'OVERDUE') {
      return { kind: 'overdue', label: 'Overdue' }
    }
    // Fallback: client-side overdue check
    if (bill.dueDate) {
      const today = new Date().setHours(0, 0, 0, 0)
      const due = new Date(bill.dueDate).setHours(0, 0, 0, 0)
      if (due < today && balance > 0) {
        return { kind: 'overdue', label: 'Overdue' }
      }
    }
    if (bill.status === 'PARTIALLY_PAID' || (balance < total && balance > 0)) {
      return { kind: 'partial', label: 'Partially Paid' }
    }
    return { kind: 'open', label: 'Unpaid' }
  }

  const rows = useMemo(() => bills.map((bill) => {
    const status = getBillStatus(bill)
    const isUnpaid = status.kind !== 'closed' && status.kind !== 'partial' && status.kind !== 'voided'
    const canVoid = status.kind !== 'voided' && (isAdmin || (bill.createdByUserId != null && bill.createdByUserId === me?.userId && isUnpaid))
    return {
      id: bill.id.toString(),
      date: bill.txnDate || '—',
      no: bill.docNumber || '—',
      vendor: bill.supplier?.name || '—',
      memo: bill.memo || '',
      amount: Number.parseFloat(bill.totalAmt) || 0,
      balance: Number.parseFloat(bill.balance) || 0,
      status,
      dueDate: bill.dueDate || '',
      voidReason: bill.voidReason || '',
      canVoid,
    }
  }), [bills, isAdmin, me?.userId])

  const filteredAndSorted = useMemo(() => {
    let result = [...rows]

    // Search
    const q = searchText.trim().toLowerCase()
    if (q) {
      result = result.filter((row) =>
        row.vendor.toLowerCase().includes(q) ||
        row.no.toLowerCase().includes(q) ||
        row.memo.toLowerCase().includes(q) ||
        row.amount.toString().includes(q)
      )
    }

    // Status filter
    if (selectedStatuses.size > 0) {
      const statusMap = { open: 'open', partial: 'partial', paid: 'closed', overdue: 'overdue', voided: 'voided' }
      result = result.filter((row) =>
        Array.from(selectedStatuses).some((k) => row.status.kind === statusMap[k])
      )
    }

    // Date range
    if (dateFrom) result = result.filter((row) => row.date >= dateFrom)
    if (dateTo) result = result.filter((row) => row.date <= dateTo)

    // Sort
    const [field, dir] = sortBy.split('-')
    result.sort((a, b) => {
      let cmp = 0
      switch (field) {
        case 'date': cmp = (a.date || '').localeCompare(b.date || ''); break
        case 'vendor': cmp = (a.vendor || '').localeCompare(b.vendor || ''); break
        case 'docNumber': cmp = (a.no || '').localeCompare(b.no || ''); break
        case 'amount': cmp = a.amount - b.amount; break
        default: cmp = 0
      }
      return dir === 'desc' ? -cmp : cmp
    })

    return result
  }, [rows, searchText, selectedStatuses, sortBy, dateFrom, dateTo])

  const stats = useMemo(() => {
    const active = rows.filter((r) => r.status.kind !== 'voided')
    const total = active.length
    const totalAmount = active.reduce((s, r) => s + r.amount, 0)
    const paid = active.filter((r) => r.status.kind === 'closed').length
    const overdue = active.filter((r) => r.status.kind === 'overdue').length
    const openAmt = active.filter((r) => r.status.kind !== 'closed').reduce((s, r) => s + r.balance, 0)
    return { total, totalAmount, paid, overdue, openAmt }
  }, [rows])

  const filteredTotal = filteredAndSorted
    .filter((r) => r.status.kind !== 'voided')
    .reduce((s, r) => s + r.amount, 0)
  const hasVoidedInFiltered = filteredAndSorted.some((r) => r.status.kind === 'voided')

  const selectableRows = useMemo(
    () => filteredAndSorted.filter((r) => r.status.kind !== 'voided'),
    [filteredAndSorted]
  )
  const selectedRows = useMemo(
    () => rows.filter((r) => selected.has(r.id)),
    [rows, selected]
  )
  const canPaySelected = selectedRows.length > 0 && selectedRows.every((r) => r.status.kind !== 'closed' && r.status.kind !== 'voided')
  const canVoidSelected = selectedRows.length > 0 && selectedRows.every((r) => r.canVoid)

  function toggleRow(id) {
    const target = rows.find((r) => r.id === id)
    if (target?.status.kind === 'voided') return
    setSelected((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next })
  }
  function toggleAll() {
    if (selectableRows.length > 0 && selectableRows.every((r) => selected.has(r.id))) setSelected(new Set())
    else setSelected(new Set(selectableRows.map((r) => r.id)))
  }
  function toggleStatusKey(key) {
    if (key === 'all') {
      setSelectedStatuses(new Set())
      return
    }
    setSelectedStatuses((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }
  function selectSingleStatus(key) {
    if (key === 'all') {
      setSelectedStatuses(new Set())
    } else {
      setSelectedStatuses(new Set([key]))
    }
  }
  function clearFilters() {
    setSearchText(''); setSelectedStatuses(new Set()); setSortBy('date-desc'); setDateFrom(''); setDateTo('')
  }

  function handleVoid(row) {
    setVoidError('')
    setVoidTarget({ mode: 'single', row })
  }

  function handleBatchVoid() {
    if (selected.size === 0) return
    setVoidError('')
    setVoidTarget({ mode: 'batch', ids: Array.from(selected) })
  }

  async function confirmVoid(reason) {
    if (!voidTarget) return
    setVoidLoading(true)
    setVoidError('')
    try {
      const token = await getFreshToken()
      if (!token) return

      if (voidTarget.mode === 'single') {
        const { row } = voidTarget
        const res = await api(`/bill/${row.id}/void`, {
          method: 'POST',
          token,
          body: { reason },
        })
        if (isAdmin) {
          setBills((prev) =>
            prev.map((b) =>
              b.id.toString() === row.id.toString()
                ? { ...b, status: 'VOIDED', balance: 0, voidReason: res?.voidReason ?? reason, voidedAt: res?.voidedAt }
                : b
            )
          )
        } else {
          setBills((prev) => prev.filter((b) => b.id.toString() !== row.id.toString()))
        }
      } else {
        const { ids } = voidTarget
        await Promise.all(
          ids.map((id) => api(`/bill/${id}/void`, { method: 'POST', token, body: { reason } }))
        )
        if (isAdmin) {
          setBills((prev) =>
            prev.map((b) =>
              ids.includes(b.id.toString()) ? { ...b, status: 'VOIDED', balance: 0, voidReason: reason } : b
            )
          )
        } else {
          setBills((prev) => prev.filter((b) => !ids.includes(b.id.toString())))
        }
        setSelected(new Set())
      }
      setVoidTarget(null)
    } catch (err) {
      setVoidError(err instanceof Error ? err.message : 'Could not void bill(s)')
    } finally {
      setVoidLoading(false)
    }
  }

  async function handlePayBill(billId, balance) {
    if (!window.confirm(`Make full payment of $${Number(balance).toFixed(2)} for this bill?`)) return
    try {
      const token = await getFreshToken()
      if (!token) return
      const refNo = 'PAY-' + Math.floor(10000 + Math.random() * 90000)
      await api('/bill/payment', {
        method: 'POST',
        token,
        body: {
          refNo,
          paymentDate: new Date().toISOString().slice(0, 10),
          depositTo: 'Bank',
          payments: [{ billId: Number(billId), amount: Number(balance) }],
        },
      })
      const data = await api('/bill', { token })
      setBills(data || [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record payment')
    }
  }

  const hasActiveFilters = searchText || selectedStatuses.size > 0 || dateFrom || dateTo

  return (
    <DashboardLayout activeNav="bills">
      <div className="space-y-6" style={{ animation: 'fadeIn 0.4s ease-out' }}>
        {/* Simple Header */}
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-[28px] font-bold tracking-tight text-[#111827]">Bills</h2>
            {/*<p className="mt-0.5 text-[14px] font-medium text-[#6B7280]">*/}
            {/*  {stats.total} total bill{stats.total !== 1 ? 's' : ''} · {formatMoney(stats.totalAmount)}*/}
            {/*</p>*/}
          </div>
          <button
            type="button"
            onClick={() => navigate('/bill/new')}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#E11D48] px-5 text-[14px] font-bold text-white shadow-sm hover:bg-[#BE123C] transition-all"
          >
            New Bill
          </button>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-4 gap-4">
          {[
            { label: 'Total Bills', value: stats.total, sub: formatMoney(stats.totalAmount), color: 'border-l-rose-500', icon: HiOutlineReceiptPercent, iconBg: 'bg-rose-50 text-rose-600' },
            { label: 'Paid', value: stats.paid, sub: `of ${stats.total}`, color: 'border-l-emerald-500', icon: HiOutlineCheckCircle, iconBg: 'bg-emerald-50 text-emerald-600' },
            { label: 'Overdue', value: stats.overdue, sub: 'need attention', color: 'border-l-red-500', icon: HiOutlineExclamationCircle, iconBg: 'bg-red-50 text-red-600' },
            { label: 'Outstanding', value: formatMoney(stats.openAmt), sub: 'unpaid balance', color: 'border-l-amber-500', icon: HiOutlineBanknotes, iconBg: 'bg-amber-50 text-amber-600' },
          ].map((card, i) => (
            <div
              key={i}
              className={`rounded-2xl border border-[#E5E7EB] border-l-[3px] ${card.color} bg-white p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md`}
              style={{ animation: `fadeIn 0.4s ease-out ${i * 0.08}s both` }}
            >
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[12px] font-semibold uppercase tracking-wide text-[#6B7280]">{card.label}</p>
                  <p className="mt-1 text-[28px] font-bold tabular-nums text-[#111827]">{card.value}</p>
                  <p className="mt-0.5 text-[13px] font-medium text-[#9CA3AF]">{card.sub}</p>
                </div>
                <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${card.iconBg}`}>
                  <card.icon className="h-5 w-5" />
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Filters & Table */}
        <div className="rounded-2xl border border-[#E5E7EB] bg-white shadow-sm">
          {/* Filter Bar */}
          <div className="border-b border-[#E5E7EB] p-5">
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative flex-1 min-w-[240px] max-w-[360px]">
                  <HiOutlineMagnifyingGlass className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
                  <input
                    type="search"
                    placeholder="Search bills, vendors, amounts..."
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] pl-10 pr-3 text-[13px] text-[#111827] placeholder-[#9CA3AF] transition-colors focus:border-rose-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-rose-500"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <HiOutlineCalendarDays className="h-4 w-4 text-[#9CA3AF]" />
                  <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)}
                    className="h-10 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 text-[13px] text-[#111827] transition-colors focus:border-rose-500 focus:outline-none" title="From date" />
                  <span className="text-[12px] font-medium text-[#9CA3AF]">to</span>
                  <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)}
                    className="h-10 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 text-[13px] text-[#111827] transition-colors focus:border-rose-500 focus:outline-none" title="To date" />
                </div>

                <div className="relative">
                  <button type="button" onClick={() => setShowSortMenu(!showSortMenu)}
                    className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 text-[13px] font-medium text-[#111827] transition-colors hover:border-rose-400">
                    <HiOutlineArrowsUpDown className="h-4 w-4 text-[#6B7280]" />
                    {SORT_OPTIONS.find((o) => o.key === sortBy)?.label || 'Sort'}
                    <HiOutlineChevronDown className="h-3.5 w-3.5 text-[#6B7280]" />
                  </button>
                  {showSortMenu && (
                    <div className="absolute right-0 top-12 z-50 w-52 rounded-xl border border-[#E5E7EB] bg-white p-1.5 shadow-xl">
                      {SORT_OPTIONS.map((opt) => (
                        <button key={opt.key} type="button"
                          onClick={() => { setSortBy(opt.key); setShowSortMenu(false) }}
                          className={`w-full rounded-lg px-3 py-2 text-left text-[13px] font-medium transition-colors ${sortBy === opt.key ? 'bg-rose-50 text-rose-700' : 'text-[#374151] hover:bg-[#F9FAFB]'}`}>
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {hasActiveFilters && (
                  <button type="button" onClick={clearFilters}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 text-[13px] font-medium text-red-600 transition-colors hover:bg-red-100">
                    <HiOutlineXMark className="h-4 w-4" /> Clear
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowStatusMenu((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition-colors ${
                      selectedStatuses.size > 0
                        ? 'border-rose-300 bg-rose-50 text-rose-700'
                        : 'border-[#E5E7EB] bg-white text-[#4B5563] hover:bg-[#F3F4F6]'
                    }`}
                    title="Choose multiple statuses to display"
                  >
                    <HiOutlineFunnel className="h-3.5 w-3.5" />
                    Filter
                    {selectedStatuses.size > 0 && (
                      <span className="ml-0.5 rounded-full bg-rose-600 px-1.5 py-0.2 text-[10px] text-white">
                        {selectedStatuses.size}
                      </span>
                    )}
                  </button>
                  {showStatusMenu && (
                    <div className="absolute left-0 top-10 z-50 w-56 rounded-xl border border-[#E5E7EB] bg-white p-2 shadow-xl">
                      <div className="mb-1.5 flex items-center justify-between px-2 py-1">
                        <span className="text-[11px] font-bold uppercase tracking-wide text-[#6B7280]">
                          Show Statuses
                        </span>
                        {selectedStatuses.size > 0 && (
                          <button
                            type="button"
                            onClick={() => setSelectedStatuses(new Set())}
                            className="text-[11px] font-semibold text-rose-600 hover:underline"
                          >
                            Show All
                          </button>
                        )}
                      </div>
                      {STATUS_OPTIONS.filter((o) => o.key !== 'all' && (isAdmin || o.key !== 'voided')).map((opt) => (
                        <label
                          key={opt.key}
                          className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-[#374151] hover:bg-[#F9FAFB]"
                        >
                          <input
                            type="checkbox"
                            checked={selectedStatuses.has(opt.key)}
                            onChange={() => toggleStatusKey(opt.key)}
                            className="h-4 w-4 rounded border-[#D1D5DB] accent-rose-600"
                          />
                          <span>{opt.label}</span>
                        </label>
                      ))}
                      <div className="mt-1.5 border-t border-[#F3F4F6] pt-1.5 text-right">
                        <button
                          type="button"
                          onClick={() => setShowStatusMenu(false)}
                          className="rounded-lg bg-rose-600 px-3 py-1 text-[12px] font-semibold text-white hover:bg-rose-700"
                        >
                          Done
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {STATUS_OPTIONS.filter((opt) => isAdmin || opt.key !== 'voided').map((opt) => {
                  const isSelected = opt.key === 'all' ? selectedStatuses.size === 0 : selectedStatuses.has(opt.key)
                  return (
                    <button key={opt.key} type="button" onClick={() => selectSingleStatus(opt.key)}
                      className={`rounded-full px-4 py-1.5 text-[12px] font-semibold transition-all ${isSelected ? 'bg-rose-600 text-white shadow-sm' : 'bg-[#F3F4F6] text-[#6B7280] hover:bg-[#E5E7EB]'}`}>
                      {opt.label}
                      {opt.key !== 'all' && (
                        <span className="ml-1.5 opacity-70">
                          {rows.filter((r) => {
                            const map = { open: 'open', partial: 'partial', paid: 'closed', overdue: 'overdue', voided: 'voided' }
                            return r.status.kind === map[opt.key]
                          }).length}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#FAFAFA] text-[11px] font-bold uppercase tracking-wide text-[#6B7280]">
                  <th className="w-10 py-3 pl-5 pr-2">
                    <input type="checkbox"
                      disabled={selectableRows.length === 0}
                      className="h-4 w-4 rounded border border-[#D1D5DB] bg-white accent-rose-600 focus:ring-2 focus:ring-rose-600/30 disabled:cursor-not-allowed disabled:opacity-40"
                      checked={selectableRows.length > 0 && selectableRows.every((r) => selected.has(r.id))} onChange={toggleAll} />
                  </th>
                  <th className="py-3 pr-4">Date</th>
                  <th className="py-3 pr-4">Bill No.</th>
                  <th className="py-3 pr-4">Vendor</th>
                  <th className="py-3 pr-4">Due Date</th>
                  <th className="py-3 pr-4 text-right">Amount</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 pr-5">Action</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i} className="border-b border-[#F3F4F6]">
                      {Array.from({ length: 8 }).map((_, j) => (
                        <td key={j} className="py-4 px-4"><div className="h-4 w-full animate-pulse rounded-lg bg-[#F3F4F6]" /></td>
                      ))}
                    </tr>
                  ))
                ) : error ? (
                  <tr><td colSpan={8} className="py-12 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <HiOutlineExclamationCircle className="h-8 w-8 text-red-400" />
                      <p className="text-[14px] font-semibold text-red-600">{error}</p>
                    </div>
                  </td></tr>
                ) : filteredAndSorted.length === 0 ? (
                  <tr><td colSpan={8} className="py-12 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <HiOutlineReceiptPercent className="h-10 w-10 text-[#D1D5DB]" />
                      <p className="text-[14px] font-semibold text-[#6B7280]">
                        {hasActiveFilters ? 'No bills match your filters' : 'No bills yet'}
                      </p>
                      {hasActiveFilters && (
                        <button type="button" onClick={clearFilters} className="mt-1 text-[13px] font-semibold text-rose-600 hover:underline">Clear all filters</button>
                      )}
                    </div>
                  </td></tr>
                ) : (
                  filteredAndSorted.map((row, i) => {
                    const isVoided = row.status.kind === 'voided'
                    return (
                    <tr key={row.id}
                      className={`border-b border-[#F3F4F6] transition-colors ${isVoided ? 'bg-gray-100/75 text-[#9CA3AF]' : `hover:bg-rose-50/30 ${selected.has(row.id) ? 'bg-rose-50/50' : i % 2 === 1 ? 'bg-[#FAFAFA]' : 'bg-white'}`}`}>
                      <td className="py-3.5 pl-5 pr-2 align-middle">
                        <input type="checkbox" disabled={isVoided}
                          className="h-4 w-4 rounded border border-[#D1D5DB] bg-white accent-rose-600 focus:ring-2 focus:ring-rose-600/30 disabled:cursor-not-allowed disabled:opacity-40"
                          checked={!isVoided && selected.has(row.id)} onChange={() => toggleRow(row.id)} />
                      </td>
                      <td className={`py-3.5 pr-4 align-middle font-medium ${isVoided ? 'text-[#9CA3AF]' : 'text-[#111827]'}`}>{row.date}</td>
                      <td className="py-3.5 pr-4 align-middle"><span className={`font-bold ${isVoided ? 'line-through text-[#9CA3AF]' : 'text-rose-700'}`}>{row.no}</span></td>
                      <td className={`py-3.5 pr-4 align-middle font-medium ${isVoided ? 'line-through text-[#9CA3AF]' : 'text-[#111827]'}`}>{row.vendor}</td>
                      <td className="py-3.5 pr-4 align-middle text-[#6B7280]">{row.dueDate || '—'}</td>
                      <td className={`py-3.5 pr-4 align-middle text-right font-semibold tabular-nums ${isVoided ? 'line-through text-[#9CA3AF]' : 'text-[#111827]'}`}>{formatMoney(row.amount)}</td>
                      <td className="py-3.5 pr-4 align-middle"><StatusBadge status={row.status} /></td>
                      <td className="py-3.5 pr-5 align-middle">
                        <div className="flex items-center gap-2">
                          {row.status.kind !== 'voided' ? (
                            <>
                              <button type="button" onClick={() => navigate(`/bill/edit/${row.id}`)}
                                className="rounded-lg px-2.5 py-1.5 text-[12px] font-semibold text-rose-700 transition-colors hover:bg-rose-50">Edit</button>
                              {row.status.kind !== 'closed' && (
                                <button type="button" onClick={() => navigate('/bill/payment', { state: { billIds: [row.id.toString()] } })}
                                  className="rounded-lg px-2.5 py-1.5 text-[12px] font-semibold text-blue-600 transition-colors hover:bg-blue-50">Pay</button>
                              )}
                              <button type="button" disabled={!row.canVoid}
                                title={row.canVoid ? 'Void bill' : "Only Admin can void paid or other users' bills"}
                                onClick={() => handleVoid(row)}
                                className="rounded-lg px-2.5 py-1.5 text-[12px] font-semibold text-red-500 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40">Void</button>
                            </>
                          ) : (
                            <span className="text-[12px] text-[#9CA3AF]" title={row.voidReason || 'Voided'}>
                              {row.voidReason ? `Reason: ${row.voidReason}` : 'Voided'}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                    )
                  })
                )}
              </tbody>
              {filteredAndSorted.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 border-[#E5E7EB] bg-[#FAFAFA]">
                    <td colSpan={5} className="py-3.5 pl-5 text-[13px] font-bold text-[#111827]">
                      Total ({filteredAndSorted.length} bill{filteredAndSorted.length !== 1 ? 's' : ''})
                    </td>
                    <td className="py-3.5 pr-4 text-right text-[14px] font-bold tabular-nums text-[#111827]">
                      {formatMoney(filteredTotal)}
                      {hasVoidedInFiltered && (
                        <span className="ml-1.5 text-[11px] font-medium text-[#9CA3AF]">(excl. voided)</span>
                      )}
                    </td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-[#E5E7EB] px-5 py-3 text-[13px]">
            <span className="font-medium text-[#6B7280]">Showing {filteredAndSorted.length} of {rows.length} bills</span>
            {selected.size > 0 && (
              <div className="flex items-center gap-3">
                <span className="font-semibold text-rose-600">{selected.size} selected</span>
                {canPaySelected && (
                  <button
                    type="button"
                    onClick={() => navigate('/bill/payment', { state: { billIds: Array.from(selected) } })}
                    className="rounded-lg bg-rose-600 px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-rose-700"
                  >
                    Pay
                  </button>
                )}
                {canVoidSelected && (
                  <button
                    type="button"
                    onClick={handleBatchVoid}
                    className="rounded-lg bg-red-50 px-3 py-1.5 text-[12px] font-semibold text-red-600 hover:bg-red-100"
                  >
                    Void
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      <VoidConfirmModal
        isOpen={Boolean(voidTarget)}
        onClose={() => !voidLoading && setVoidTarget(null)}
        onConfirm={confirmVoid}
        loading={voidLoading}
        error={voidError}
        title={
          voidTarget?.mode === 'single'
            ? `Void Bill #${voidTarget.row.no}`
            : `Void ${voidTarget?.ids?.length || 0} Selected Bill${(voidTarget?.ids?.length || 0) > 1 ? 's' : ''}`
        }
        subtitle={
          voidTarget?.mode === 'single'
            ? `${voidTarget.row.vendor} · ${formatMoney(voidTarget.row.amount)}`
            : 'All selected bills will be voided'
        }
        hasPayments={
          voidTarget?.mode === 'single'
            ? voidTarget.row.status.kind === 'closed' || voidTarget.row.status.kind === 'partial'
            : selectedRows.some((r) => r.status.kind === 'closed' || r.status.kind === 'partial')
        }
      />
    </DashboardLayout>
  )
}
