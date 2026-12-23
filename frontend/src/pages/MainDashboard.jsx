import React, { useState, useEffect, useMemo } from 'react'
import { api } from '../api'
import { useAuth } from '../context/AuthContext'
import { useNavigate } from 'react-router-dom'
import {
  HiOutlineArrowTrendingUp,
  HiOutlineArrowTrendingDown,
  HiOutlineChartBar,
  HiOutlineCreditCard,
  HiOutlineDocumentText,
  HiOutlinePaperAirplane,
  HiOutlineReceiptPercent,
  HiOutlineSparkles,
  HiOutlineBanknotes,
  HiOutlineExclamationTriangle,
  HiOutlineCalendarDays,
} from 'react-icons/hi2'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import DashboardLayout from '../components/DashboardLayout'

function formatCompactMoney(val) {
  const num = Number(val || 0)
  if (Math.abs(num) >= 1000) {
    return `$${(num / 1000).toFixed(1).replace(/\.0$/, '')}k`
  }
  return `$${Math.round(num).toLocaleString('en-US')}`
}

function formatShortDate(dateStr) {
  if (!dateStr) return '—'
  const d = new Date(`${dateStr}T00:00:00`)
  if (Number.isNaN(d.getTime())) return dateStr
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function normalizeAgingBuckets(report) {
  const buckets = report?.buckets || []
  const byName = Object.fromEntries(buckets.map((b) => [b.name, Number(b.amount || 0)]))
  const raw = [
    { key: 'Current', label: 'Current', amount: byName['Current'] || 0 },
    { key: '1-30d', label: '1-30d', amount: byName['1-30 Days'] || 0 },
    { key: '31-60d', label: '31-60d', amount: byName['31-60 Days'] || 0 },
    {
      key: '60+d',
      label: '60+d',
      amount: (byName['61-90 Days'] || 0) + (byName['90+ Days'] || 0),
    },
  ]
  const total = Number(report?.totalAmount ?? raw.reduce((s, b) => s + b.amount, 0))
  return {
    total,
    buckets: raw.map((b) => ({
      ...b,
      pct: total > 0 ? Math.round((b.amount / total) * 100) : 0,
    })),
  }
}

function mapBankLedgerEntries(entries = []) {
  return [...entries]
    .filter((r) => r.payee !== 'Void Payment' && !(r.refNo || '').startsWith('VOID-JE-PAY-'))
    .sort((a, b) => {
      const dateCmp = (b.date || '').localeCompare(a.date || '')
      if (dateCmp !== 0) return dateCmp
      return (Number(b.id) || 0) - (Number(a.id) || 0)
    })
    .slice(0, 4)
    .map((r) => {
      const isDeposit = Number(r.deposit || 0) > 0
      const amount = isDeposit ? Number(r.deposit || 0) : Number(r.payment || 0)
      const route = r.paymentId
        ? r.paymentDocType === 'Bill'
          ? `/bill/payment/edit/${r.paymentId}`
          : `/payment/edit/${r.paymentId}`
        : '/bank'

      return {
        id: `ledger-${r.id}`,
        date: r.date,
        description: r.memo || r.refNo || r.payee || 'Bank Transaction',
        category: r.payee || r.refType || 'Bank Ledger',
        amount,
        isPositive: isDeposit,
        status: isDeposit ? 'Reconciled' : 'Paid',
        route,
      }
    })
}

const AR_COLORS = ['#0F766E', '#5E9E96', '#9BA9B8', '#E2E8F0']
const AP_COLORS = ['#7B8FA6', '#A3B1C2', '#CBD5E1', '#E2E8F0']

const STATUS_BADGE_STYLES = {
  Reconciled: 'bg-emerald-50 text-emerald-700 border border-emerald-200/70',
  Paid: 'bg-slate-100 text-slate-600 border border-slate-200/70',
  Pending: 'bg-amber-50 text-amber-700 border border-amber-200/70',
  Overdue: 'bg-rose-50 text-rose-700 border border-rose-200/70',
}

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-white/95 p-3 shadow-xl backdrop-blur-md">
      <p className="mb-1.5 text-[12px] font-bold text-[#6B7280]">{label}</p>
      {payload.map((entry) => (
        <div key={entry.dataKey} className="flex items-center gap-2 text-[13px]">
          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: entry.color }} />
          <span className="font-medium text-[#374151] capitalize">{entry.dataKey}:</span>
          <span className="font-bold tabular-nums text-[#111827]">
            ${Number(entry.value || 0).toLocaleString()}
          </span>
        </div>
      ))}
    </div>
  )
}

export default function MainDashboard() {
  const navigate = useNavigate()
  const { idToken: token } = useAuth()

  const [chartData, setChartData] = useState([])
  const [chartPeriod, setChartPeriod] = useState('6M')
  const [arAging, setArAging] = useState({ total: 0, buckets: [] })
  const [apAging, setApAging] = useState({ total: 0, buckets: [] })
  const [recentActivity, setRecentActivity] = useState([])
  const [widgetsLoading, setWidgetsLoading] = useState(true)
  const [summaryCards, setSummaryCards] = useState([
    { label: 'Total Income', amount: '$0', trend: 'Loading...', trendUp: true, gradient: 'from-emerald-500 to-teal-600', icon: HiOutlineArrowTrendingUp, iconBg: 'bg-emerald-500/10 text-emerald-600' },
    { label: 'Total Expenses', amount: '$0', trend: 'Loading...', trendUp: true, gradient: 'from-rose-500 to-pink-600', icon: HiOutlineArrowTrendingDown, iconBg: 'bg-rose-500/10 text-rose-600' },
    { label: 'Bank Balance', amount: '$0', trend: 'Loading...', trendUp: true, gradient: 'from-blue-500 to-indigo-600', icon: HiOutlineBanknotes, iconBg: 'bg-blue-500/10 text-blue-600' },
    { label: 'Overdue Bills', amount: '0', trend: 'Loading...', trendUp: false, highlight: true, gradient: 'from-amber-500 to-orange-600', icon: HiOutlineExclamationTriangle, iconBg: 'bg-amber-500/10 text-amber-600' },
  ])

  useEffect(() => {
    if (!token) return;
    const loadDashboard = async () => {
      try {
        const forecastRes = await api('/api/reports/forecast', { token })

        const mappedChart = forecastRes.historicalData.map(d => ({
          month: d.month,
          revenue: d.revenue,
          expense: d.expenses
        }))
        setChartData(mappedChart)

        const lastMonth = forecastRes.historicalData[forecastRes.historicalData.length - 1] || { revenue: 0, expenses: 0 }
        const prevMonth = forecastRes.historicalData[forecastRes.historicalData.length - 2] || { revenue: 0, expenses: 0 }

        const calcTrend = (curr, prev) => {
          if (prev === 0) return '+0.0%'
          const pct = ((curr - prev) / prev) * 100
          return `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`
        }

        const incTrend = calcTrend(lastMonth.revenue, prevMonth.revenue)
        const expTrend = calcTrend(lastMonth.expenses, prevMonth.expenses)

        const formatMoney = (v) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(v)

        const dateStr = new Date().toISOString().split('T')[0]
        let bankBalance = 0
        try {
          const bs = await api(`/api/reports/balance-sheet?endDate=${dateStr}`, { token })
          const bankAcc = bs.assets.find(a => a.accountCode.startsWith('10'))
          if (bankAcc) bankBalance = bankAcc.balance
        } catch (e) { /* empty */ }

        let overdueCount = 0
        try {
          const bills = await api('/bill', { token })
          overdueCount = bills.filter(b =>
            b.status === 'OVERDUE' ||
            (b.status !== 'PAID' && b.dueDate && new Date(b.dueDate) < new Date() && (b.balance ?? b.totalAmt) > 0)
          ).length
        } catch (e) { }

        setSummaryCards([
          { label: 'Total Income', amount: formatMoney(lastMonth.revenue), trend: `${incTrend} from last month`, trendUp: !incTrend.startsWith('-'), gradient: 'from-emerald-500 to-teal-600', icon: HiOutlineArrowTrendingUp, iconBg: 'bg-emerald-500/10 text-emerald-600' },
          { label: 'Total Expenses', amount: formatMoney(lastMonth.expenses), trend: `${expTrend} from last month`, trendUp: expTrend.startsWith('-'), gradient: 'from-rose-500 to-pink-600', icon: HiOutlineArrowTrendingDown, iconBg: 'bg-rose-500/10 text-rose-600' },
          { label: 'Bank Balance', amount: formatMoney(bankBalance), trend: 'Current standing', trendUp: true, gradient: 'from-blue-500 to-indigo-600', icon: HiOutlineBanknotes, iconBg: 'bg-blue-500/10 text-blue-600' },
          { label: 'Overdue Bills', amount: String(overdueCount), trend: overdueCount > 0 ? `${overdueCount} bills need attention` : 'All caught up', trendUp: false, highlight: overdueCount > 0, gradient: 'from-amber-500 to-orange-600', icon: HiOutlineExclamationTriangle, iconBg: 'bg-amber-500/10 text-amber-600' },
        ])

        const [arRes, apRes, ledgerRes] = await Promise.allSettled([
          api('/api/reports/ar-aging', { token }),
          api('/api/reports/ap-aging', { token }),
          api('/account/bank/ledger', { token }),
        ])

        if (arRes.status === 'fulfilled') {
          setArAging(normalizeAgingBuckets(arRes.value))
        }
        if (apRes.status === 'fulfilled') {
          setApAging(normalizeAgingBuckets(apRes.value))
        }
        if (ledgerRes.status === 'fulfilled') {
          setRecentActivity(mapBankLedgerEntries(ledgerRes.value || []))
        }
      } catch (err) {
        console.error(err)
      } finally {
        setWidgetsLoading(false)
      }
    }
    loadDashboard()
  }, [token])

  const aiInsights = [
    // { title: 'Anomaly Detected', description: 'Unusual expense pattern detected in Marketing category', type: 'alert' },
    { title: 'Spending Analysis', description: 'Your office supplies spending is 23% lower than industry average', type: 'insight' },
    { title: 'Monthly Forecast', description: 'Projected cash flow: $45,200 by month-end', type: 'forecast' },
  ]

  const quickQuestions = ["What's my cash runway?", 'Show Q4 expenses', 'Tax filing checklist']

  const visibleChartData = useMemo(() => {
    if (chartPeriod === '3M') return chartData.slice(-3)
    if (chartPeriod === '6M') return chartData.slice(-6)
    if (chartPeriod === '1Y') return chartData.slice(-12)
    return chartData
  }, [chartData, chartPeriod])

  const today = new Date()
  const greeting = today.getHours() < 12 ? 'Good morning' : today.getHours() < 17 ? 'Good afternoon' : 'Good evening'

  return (
    <DashboardLayout activeNav="dashboard">
      <div className="space-y-6" style={{ animation: 'fadeIn 0.4s ease-out' }}>
        {/* Simple Welcome Banner */}
        <div>
          <div className="flex items-center gap-2 mb-1">
            <HiOutlineCalendarDays className="h-4 w-4 text-[#6B7280]" />
            <span className="text-[13px] font-medium text-[#6B7280]">
              {today.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
            </span>
          </div>
          <h2 className="text-[32px] font-bold tracking-tight text-[#111827]">{greeting} 👋</h2>
          <p className="mt-1 text-[15px] font-medium text-[#6B7280]">Here's what's happening with your finances today.</p>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-4 gap-5">
          {summaryCards.map((card, index) => (
            <div
              key={index}
              className="group relative overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-sm transition-all hover:-translate-y-1 hover:shadow-lg"
              style={{ animation: `fadeIn 0.4s ease-out ${index * 0.1}s both` }}
            >
              <div className={`absolute -right-6 -top-6 h-24 w-24 rounded-full bg-gradient-to-br ${card.gradient} opacity-[0.06] transition-transform group-hover:scale-125`} />
              <div className="relative">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[13px] font-semibold text-[#6B7280]">{card.label}</span>
                  <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${card.iconBg} transition-transform group-hover:scale-110`}>
                    <card.icon className="w-5 h-5" />
                  </div>
                </div>
                <div className="text-[32px] font-bold tabular-nums text-[#111827] leading-none">{card.amount}</div>
                <div className={`mt-2 text-[13px] font-semibold ${card.trendUp ? 'text-emerald-600' : card.highlight ? 'text-amber-600' : 'text-[#6B7280]'}`}>
                  {card.trend}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* AI Insights (commented out)
        <div className="relative overflow-hidden rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 via-teal-50 to-cyan-50 p-7">
          <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-emerald-200/30" />
          <div className="relative">
            <div className="flex items-center gap-2 mb-5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
                <HiOutlineSparkles className="w-5 h-5" />
              </div>
              <h2 className="text-[#111827] text-xl font-bold">AI Financial Insights</h2>
            </div>
            <div className="grid grid-cols-3 gap-4 mb-5">
              {aiInsights.map((insight, index) => (
                <div
                  key={index}
                  className="rounded-xl border border-white/80 bg-white/70 p-5 backdrop-blur-sm transition-all hover:-translate-y-0.5 hover:bg-white hover:shadow-md"
                >
                  <div className="flex items-start gap-3 mb-3">
                    {insight.type === 'alert' && (
                      <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-100">
                        <div className="h-2 w-2 rounded-full bg-amber-500" />
                      </div>
                    )}
                    {insight.type === 'insight' && (
                      <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100">
                        <HiOutlineChartBar className="w-3.5 h-3.5 text-emerald-600" />
                      </div>
                    )}
                    {insight.type === 'forecast' && (
                      <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-100">
                        <HiOutlineArrowTrendingUp className="w-3.5 h-3.5 text-blue-600" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <h3 className="text-[#111827] text-[14px] font-bold mb-1">{insight.title}</h3>
                      <p className="text-[#64748B] text-[13px] leading-relaxed">{insight.description}</p>
                    </div>
                  </div>
                  {insight.type === 'alert' && (
                    <button type="button" className="text-emerald-700 text-[13px] font-semibold hover:underline">
                      Review →
                    </button>
                  )}
                </div>
              ))}
            </div>
            <button
              type="button"
              className="inline-flex items-center gap-2 bg-emerald-700 text-white text-[14px] font-bold px-6 py-3 rounded-xl hover:bg-emerald-800 transition-all shadow-sm active:scale-[0.97]"
            >
              <HiOutlineSparkles className="h-4 w-4" />
              Ask AI Assistant
            </button>
          </div>
        </div>
        */}

        {/* Quick Actions */}
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-sm">
          <h2 className="text-[#111827] text-lg font-bold mb-5">Quick Actions</h2>
          <div className="grid grid-cols-3 gap-4">
            {[
              { label: 'New Invoice', icon: HiOutlineDocumentText, onClick: () => navigate('/invoice/new'), gradient: 'from-emerald-600 to-teal-600' },
              { label: 'New Bill', icon: HiOutlineReceiptPercent, onClick: () => navigate('/bill/new'), gradient: 'from-rose-600 to-pink-600' },
              { label: 'Record Payment', icon: HiOutlineCreditCard, onClick: () => navigate('/invoice/payment'), gradient: 'from-blue-600 to-indigo-600' },
            ].map((action, i) => (
              <button
                key={i}
                type="button"
                onClick={action.onClick}
                className={`group relative overflow-hidden bg-gradient-to-br ${action.gradient} text-white rounded-xl min-h-[64px] px-6 flex items-center justify-center gap-3 shadow-sm transition-all hover:shadow-lg hover:-translate-y-0.5 active:scale-[0.97]`}
              >
                <div className="absolute inset-0 bg-white/0 transition-colors group-hover:bg-white/10" />
                <action.icon className="w-6 h-6 relative" />
                <span className="text-[15px] font-bold relative">{action.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Chart + AI Assistant */}
        <div className="grid grid-cols-1 gap-6">
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-7 shadow-sm">
            <div className="flex items-center justify-between mb-6 gap-3">
              <h2 className="text-[#111827] text-[22px] font-bold">Profit & Loss Overview</h2>
              <div className="flex items-center gap-1 rounded-xl bg-[#F3F4F6] p-1">
                {['3M', '6M', '1Y', 'All'].map((period) => (
                  <button
                    type="button"
                    key={period}
                    onClick={() => setChartPeriod(period)}
                    className={`px-4 py-2 rounded-lg text-[13px] font-semibold transition-all cursor-pointer ${
                      chartPeriod === period
                        ? 'bg-white text-emerald-700 shadow-sm'
                        : 'text-[#64748B] hover:text-[#111827]'
                    }`}
                  >
                    {period}
                  </button>
                ))}
              </div>
            </div>

            <ResponsiveContainer width="100%" height={320}>
              <AreaChart data={visibleChartData}>
                <defs>
                  <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0F766E" stopOpacity={0.15} />
                    <stop offset="100%" stopColor="#0F766E" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="expGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#F59E0B" stopOpacity={0.1} />
                    <stop offset="100%" stopColor="#F59E0B" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#F3F4F6" vertical={false} />
                <XAxis
                  dataKey="month"
                  axisLine={false}
                  tickLine={false}
                  padding={{ left: 12, right: 12 }}
                  interval={visibleChartData.length <= 26 ? 0 : 'preserveStartEnd'}
                  tick={{ fill: '#6B7280', fontSize: 12 }}
                />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: '#6B7280', fontSize: 12 }} tickFormatter={(v) => `$${v / 1000}k`} />
                <Tooltip content={<CustomTooltip />} />
                <Area type="monotone" dataKey="revenue" stroke="#0F766E" strokeWidth={2.5} fill="url(#revGrad)" dot={{ fill: '#0F766E', r: 4, strokeWidth: 2, stroke: '#fff' }} activeDot={{ r: 6, strokeWidth: 2, stroke: '#fff' }} />
                <Area type="monotone" dataKey="expense" stroke="#F59E0B" strokeWidth={2.5} fill="url(#expGrad)" dot={{ fill: '#F59E0B', r: 4, strokeWidth: 2, stroke: '#fff' }} activeDot={{ r: 6, strokeWidth: 2, stroke: '#fff' }} />
              </AreaChart>
            </ResponsiveContainer>

            <div className="flex items-center justify-center gap-8 mt-4">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-[#0F766E]" />
                <span className="text-[#6B7280] text-[13px] font-medium">Revenue</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-[#F59E0B]" />
                <span className="text-[#6B7280] text-[13px] font-medium">Expense</span>
              </div>
            </div>
          </div>

          {/* AI Accounting Assistant (commented out)
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-sm flex flex-col">
            <div className="flex items-center gap-2 mb-5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white">
                <HiOutlineSparkles className="w-4 h-4" />
              </div>
              <h2 className="text-[#111827] text-lg font-bold">AI Accounting Assistant</h2>
            </div>

            <div className="flex flex-col gap-2.5 mb-6">
              {quickQuestions.map((question, index) => (
                <button
                  type="button"
                  key={index}
                  className="bg-[#F3F4F6] text-[#374151] text-[13px] font-medium px-4 py-2.5 rounded-xl hover:bg-emerald-50 hover:text-emerald-700 transition-all text-left"
                >
                  {question}
                </button>
              ))}
            </div>

            <div className="mt-auto">
              <div className="relative">
                <input
                  type="text"
                  placeholder="Ask me anything about your finances..."
                  className="w-full h-11 px-4 pr-12 border border-[#E5E7EB] rounded-xl text-[13px] text-[#111827] placeholder-[#9CA3AF] focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-colors"
                />
                <button
                  type="button"
                  className="absolute right-1.5 top-1.5 w-8 h-8 bg-emerald-600 rounded-lg flex items-center justify-center hover:bg-emerald-700 transition-all active:scale-95"
                >
                  <HiOutlinePaperAirplane className="w-4 h-4 text-white" />
                </button>
              </div>
              <div className="mt-3 text-center">
                <span className="text-[#9CA3AF] text-[11px] font-medium">Powered by AI · Ask about invoices, expenses, forecasts</span>
              </div>
            </div>
          </div>
          */}
        </div>

        {/* AR/AP Aging & Recent Ledger Activity */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* AR/AP Aging */}
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-sm">
            <div className="mb-5">
              <h2 className="text-[#111827] text-[18px] font-bold">AR/AP Aging</h2>
              <p className="mt-0.5 text-[13px] font-medium text-[#6B7280] tabular-nums">
                Total AR: ${Math.round(arAging.total).toLocaleString('en-US')} · Total AP: ${Math.round(apAging.total).toLocaleString('en-US')}
              </p>
            </div>

            {widgetsLoading ? (
              <div className="space-y-5">
                <div className="h-14 rounded-xl bg-slate-100 animate-pulse" />
                <div className="h-14 rounded-xl bg-slate-100 animate-pulse" />
              </div>
            ) : (
              <div className="space-y-5">
                {[
                  { title: 'Receivables', data: arAging, colors: AR_COLORS, showAmount: true },
                  { title: 'Payables', data: apAging, colors: AP_COLORS, showAmount: false },
                ].map((section) => {
                  const nonZeroBuckets = section.data.buckets.filter((b) => b.amount > 0)
                  return (
                    <div key={section.title}>
                      <div className="text-[14px] font-semibold text-[#111827] mb-2">{section.title}</div>
                      <div className="h-3.5 w-full flex items-center gap-0.5 rounded-full overflow-hidden bg-[#F3F4F6]">
                        {section.data.total > 0 ? (
                          nonZeroBuckets.map((bucket) => {
                            const colorIdx = section.data.buckets.findIndex((b) => b.key === bucket.key)
                            const widthPct = (bucket.amount / section.data.total) * 100
                            return (
                              <div
                                key={bucket.key}
                                className="h-full transition-all duration-300 first:rounded-l-full last:rounded-r-full"
                                style={{
                                  width: `${widthPct}%`,
                                  backgroundColor: section.colors[colorIdx],
                                }}
                                title={`${bucket.label}: ${bucket.pct}% ($${bucket.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`}
                              />
                            )
                          })
                        ) : (
                          <div className="h-full w-full rounded-full bg-[#F3F4F6]" />
                        )}
                      </div>
                      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-[#4B5563]">
                        {section.data.buckets.map((bucket, idx) => (
                          <div key={bucket.key} className="inline-flex items-center gap-1.5 tabular-nums">
                            <span
                              className="h-2 w-2 rounded-full shrink-0"
                              style={{ backgroundColor: section.colors[idx] }}
                            />
                            <span>
                              {bucket.label}: {bucket.pct}%
                              {section.showAmount ? ` (${formatCompactMoney(bucket.amount)})` : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Recent Ledger Activity */}
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-sm flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-[#111827] text-[18px] font-bold">Recent Ledger Activity</h2>
              <button
                type="button"
                onClick={() => navigate('/bank')}
                className="text-[13px] font-semibold text-[#0F766E] hover:text-[#0D655E] hover:underline cursor-pointer"
              >
                View All
              </button>
            </div>

            {widgetsLoading ? (
              <div className="space-y-3">
                {[...Array(4)].map((_, i) => (
                  <div key={i} className="h-10 rounded-lg bg-slate-100 animate-pulse" />
                ))}
              </div>
            ) : recentActivity.length === 0 ? (
              <div className="flex-1 flex items-center justify-center py-10 text-[13px] text-[#6B7280]">
                No recent ledger activity yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] text-[12px] font-semibold text-[#6B7280]">
                      <th className="pb-2.5 pr-3 font-semibold">Date</th>
                      <th className="pb-2.5 pr-3 font-semibold">Description</th>
                      <th className="pb-2.5 pr-3 font-semibold">Category</th>
                      <th className="pb-2.5 pr-3 font-semibold text-right">Amount</th>
                      <th className="pb-2.5 pl-2 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3F4F6]">
                    {recentActivity.map((row) => (
                      <tr
                        key={row.id}
                        onClick={() => row.route && navigate(row.route)}
                        className="group hover:bg-[#F9FAFB] transition-colors cursor-pointer"
                      >
                        <td className="py-3 pr-3 text-[13px] text-[#4B5563] whitespace-nowrap">
                          {formatShortDate(row.date)}
                        </td>
                        <td className="py-3 pr-3 text-[13px] font-medium text-[#111827] max-w-[160px] truncate">
                          {row.description}
                        </td>
                        <td className="py-3 pr-3 text-[13px] text-[#4B5563] max-w-[140px] truncate">
                          {row.category}
                        </td>
                        <td
                          className={`py-3 pr-3 text-[13px] font-semibold tabular-nums text-right whitespace-nowrap ${
                            row.isPositive ? 'text-[#0F766E]' : 'text-[#111827]'
                          }`}
                        >
                          {row.isPositive ? '+' : '-'}$
                          {Math.abs(row.amount).toLocaleString('en-US', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </td>
                        <td className="py-3 pl-2 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              STATUS_BADGE_STYLES[row.status] || STATUS_BADGE_STYLES.Pending
                            }`}
                          >
                            {row.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </DashboardLayout>
  )
}
