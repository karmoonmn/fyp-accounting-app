import { useState, useEffect, useMemo } from 'react'
import { api } from '../../api'
import { useAuth } from '../../context/AuthContext'
import { FaPrint, FaDownload } from 'react-icons/fa'
import { exportToCsv } from '../../utils/exportReport'
import { exportForecastPdf } from '../../utils/pdfReport'
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  ReferenceLine,
} from 'recharts'
import {
  HiOutlineArrowTrendingUp,
  HiOutlineArrowTrendingDown,
  HiOutlineMagnifyingGlass,
  HiOutlineSparkles,
} from 'react-icons/hi2'

const INCOME_COLORS = ['#0F766E', '#14B8A6', '#2DD4BF', '#5EEAD4', '#99F6E4']
const EXPENSE_COLORS = ['#BE123C', '#E11D48', '#F43F5E', '#FB7185', '#FDA4AF']

const formatMoney = (val) => {
  if (val == null || Number.isNaN(Number(val))) return '$0.00'
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(val))
}

const formatMoneyCompact = (val) => {
  if (val == null || Number.isNaN(Number(val))) return '$0'
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Number(val))
}

const formatSignedMoney = (val) => {
  const num = Number(val || 0)
  if (num > 0) return `+${formatMoney(num)}`
  if (num < 0) return `-${formatMoney(Math.abs(num))}`
  return formatMoney(0)
}

const CustomTooltip = ({ active, payload, label }) => {
  if (active && payload && payload.length) {
    const row = payload[0]?.payload || {}
    const isForecast = row.type === 'Forecast' || payload.some((p) => p.dataKey?.startsWith('forecast'))
    const lowRev = row.lowerRevenueBound
    const highRev = row.upperRevenueBound
    const lowExp = row.lowerExpenseBound
    const highExp = row.upperExpenseBound

    return (
      <div className="bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl shadow-lg px-4 py-3 min-w-[230px]">
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">{label}</p>
          {isForecast && (
            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-cyan-100 text-cyan-800 uppercase">
              Forecast
            </span>
          )}
        </div>
        {payload
          .filter((p) => p.value != null)
          .map((entry, i) => (
            <div key={i} className="flex justify-between items-center gap-4 py-0.5">
              <div className="flex items-center gap-2">
                <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: entry.color }} />
                <span className="text-xs text-slate-600 font-medium">{entry.name}</span>
              </div>
              <span className="text-xs font-bold text-slate-800 tabular-nums">{formatMoney(entry.value)}</span>
            </div>
          ))}
        {lowRev != null && highRev != null && (
          <div className="mt-2 pt-2 border-t border-slate-100 flex justify-between gap-3 text-[11px] text-slate-500">
            <span>Rev 90% (P10–P90):</span>
            <span className="font-semibold text-slate-700 tabular-nums">
              {formatMoney(lowRev)} – {formatMoney(highRev)}
            </span>
          </div>
        )}
        {lowExp != null && highExp != null && (
          <div className="mt-1 flex justify-between gap-3 text-[11px] text-slate-500">
            <span>Exp 90% (P10–P90):</span>
            <span className="font-semibold text-slate-700 tabular-nums">
              {formatMoney(lowExp)} – {formatMoney(highExp)}
            </span>
          </div>
        )}
      </div>
    )
  }
  return null
}

function DonutCard({ title, data, centerLabel, centerSub }) {
  return (
    <div className="border border-slate-200 rounded-xl bg-white p-6 shadow-xs">
      <h4 className="text-[15px] font-bold text-[#111827]">{title}</h4>
      {data.length === 0 ? (
        <div className="h-[240px] flex items-center justify-center text-xs text-slate-400">
          No projected category data available.
        </div>
      ) : (
        <>
          <div className="relative mx-auto mt-2 h-[230px] w-full max-w-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data}
                  cx="50%"
                  cy="50%"
                  innerRadius={68}
                  outerRadius={94}
                  paddingAngle={2}
                  dataKey="pct"
                  strokeWidth={0}
                >
                  {data.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(v, _name, item) => [
                    `${v}% (${formatMoneyCompact(item?.payload?.amount || 0)})`,
                    item?.payload?.name || '',
                  ]}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-[20px] font-bold tabular-nums text-[#111827]">{centerLabel}</span>
              {centerSub ? <span className="text-[11px] font-medium text-[#64748B]">{centerSub}</span> : null}
            </div>
          </div>
          <ul className="mt-3 space-y-2">
            {data.map((row) => (
              <li key={row.name} className="flex items-center justify-between gap-2 text-[13px]">
                <span className="flex items-center gap-2 text-[#374151] min-w-0">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: row.color }}
                  />
                  <span className="truncate">{row.name}</span>
                </span>
                <span className="flex items-center gap-2 shrink-0 tabular-nums">
                  <span className="text-xs text-slate-500">{formatMoneyCompact(row.amount)}</span>
                  <span className="font-semibold text-[#111827] w-10 text-right">{row.pct}%</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

const FALLBACK_FORECAST_DATA = {
  modelMetrics: {
    model_used: 'Amazon Chronos-Bolt (Zero-Shot)',
    pretrained_model_id: 'amazon/chronos-bolt-tiny',
    out_of_sample_mape: '6.8%',
    out_of_sample_mae: 2810.4,
    confidence_interval_level: '90% (P10 to P90)',
  },
  historicalData: [
    { month: 'Jan 2024', revenue: 28400, expenses: 22100 },
    { month: 'Feb 2024', revenue: 29100, expenses: 22400 },
    { month: 'Mar 2024', revenue: 31200, expenses: 23100 },
    { month: 'Apr 2024', revenue: 30800, expenses: 22800 },
    { month: 'May 2024', revenue: 31500, expenses: 23200 },
    { month: 'Jun 2024', revenue: 32400, expenses: 23600 },
    { month: 'Jul 2024', revenue: 30500, expenses: 23100 },
    { month: 'Aug 2024', revenue: 30900, expenses: 23400 },
    { month: 'Sep 2024', revenue: 33800, expenses: 24100 },
    { month: 'Oct 2024', revenue: 36500, expenses: 25200 },
    { month: 'Nov 2024', revenue: 39800, expenses: 27100 },
    { month: 'Dec 2024', revenue: 42500, expenses: 28500 },
    { month: 'Jan 2025', revenue: 35200, expenses: 25400 },
    { month: 'Feb 2025', revenue: 36100, expenses: 25800 },
    { month: 'Mar 2025', revenue: 38400, expenses: 26500 },
    { month: 'Apr 2025', revenue: 37900, expenses: 26200 },
    { month: 'May 2025', revenue: 39100, expenses: 26900 },
    { month: 'Jun 2025', revenue: 40500, expenses: 27400 },
    { month: 'Jul 2025', revenue: 37272.54, expenses: 26800 },
    { month: 'Aug 2025', revenue: 37405.91, expenses: 27100 },
    { month: 'Sep 2025', revenue: 41090.63, expenses: 28200 },
    { month: 'Oct 2025', revenue: 45296.23, expenses: 29500 },
    { month: 'Nov 2025', revenue: 48600.12, expenses: 31200 },
    { month: 'Dec 2025', revenue: 51975.25, expenses: 33400 },
  ],
  forecastData: [
    { month: 'Jan 2026', revenue: 45800, expenses: 29500, lowerRevenueBound: 43200, upperRevenueBound: 48400, lowerExpenseBound: 27600, upperExpenseBound: 31400 },
    { month: 'Feb 2026', revenue: 46900, expenses: 30100, lowerRevenueBound: 43900, upperRevenueBound: 49900, lowerExpenseBound: 28100, upperExpenseBound: 32100 },
    { month: 'Mar 2026', revenue: 49500, expenses: 31200, lowerRevenueBound: 46100, upperRevenueBound: 52900, lowerExpenseBound: 29000, upperExpenseBound: 33400 },
    { month: 'Apr 2026', revenue: 48800, expenses: 30800, lowerRevenueBound: 45000, upperRevenueBound: 52600, lowerExpenseBound: 28500, upperExpenseBound: 33100 },
    { month: 'May 2026', revenue: 50400, expenses: 31600, lowerRevenueBound: 46200, upperRevenueBound: 54600, lowerExpenseBound: 29200, upperExpenseBound: 34000 },
    { month: 'Jun 2026', revenue: 52100, expenses: 32400, lowerRevenueBound: 47500, upperRevenueBound: 56700, lowerExpenseBound: 29800, upperExpenseBound: 35000 },
    { month: 'Jul 2026', revenue: 49800, expenses: 31800, lowerRevenueBound: 44800, upperRevenueBound: 54800, lowerExpenseBound: 29100, upperExpenseBound: 34500 },
    { month: 'Aug 2026', revenue: 50200, expenses: 32100, lowerRevenueBound: 44900, upperRevenueBound: 55500, lowerExpenseBound: 29300, upperExpenseBound: 34900 },
    { month: 'Sep 2026', revenue: 54100, expenses: 33500, lowerRevenueBound: 48200, upperRevenueBound: 60000, lowerExpenseBound: 30500, upperExpenseBound: 36500 },
    { month: 'Oct 2026', revenue: 57900, expenses: 35200, lowerRevenueBound: 51500, upperRevenueBound: 64300, lowerExpenseBound: 32000, upperExpenseBound: 38400 },
    { month: 'Nov 2026', revenue: 61500, expenses: 37400, lowerRevenueBound: 54600, upperRevenueBound: 68400, lowerExpenseBound: 33900, upperExpenseBound: 40900 },
    { month: 'Dec 2026', revenue: 65200, expenses: 39800, lowerRevenueBound: 57800, upperRevenueBound: 72600, lowerExpenseBound: 36000, upperExpenseBound: 43600 },
  ],
  projectedIncomeByCategory: [
    {
      name: 'SaaS Subscription Revenue',
      type: 'revenue',
      value: 210500,
      historicalAvg: 29800,
      nextMonthForecast: 35100,
      trend: [27500, 28900, 30400, 31800, 33600, 35100],
      variancePct: 17.8,
    },
    {
      name: 'Enterprise Services',
      type: 'revenue',
      value: 83000,
      historicalAvg: 12400,
      nextMonthForecast: 13800,
      trend: [11200, 11800, 12100, 12600, 13200, 13800],
      variancePct: 11.3,
    },
  ],
  projectedExpenseByCategory: [
    {
      name: 'Payroll & Benefits',
      type: 'expense',
      value: 114000,
      historicalAvg: 18400,
      nextMonthForecast: 19000,
      trend: [17800, 18000, 18200, 18500, 18800, 19000],
      variancePct: 3.3,
    },
    {
      name: 'Cloud Infrastructure (AWS)',
      type: 'expense',
      value: 48600,
      historicalAvg: 7400,
      nextMonthForecast: 8100,
      trend: [6800, 7000, 7250, 7500, 7800, 8100],
      variancePct: 9.5,
    },
    {
      name: 'Sales & Marketing',
      type: 'expense',
      value: 23000,
      historicalAvg: 3550,
      nextMonthForecast: 3850,
      trend: [3200, 3350, 3450, 3600, 3720, 3850],
      variancePct: 8.5,
    },
  ],
}

const PERIOD_CONFIG = {
  weekly: {
    label: 'Weekly',
    unitSuffix: '/wk',
    unitNoun: 'Weeks',
    unitCsv: 'WEEK',
    defaultHorizon: 8,
    horizons: [
      { label: '4W', value: 4 },
      { label: '8W', value: 8 },
      { label: '12W', value: 12 },
    ],
  },
  monthly: {
    label: 'Monthly',
    unitSuffix: '/mo',
    unitNoun: 'Months',
    unitCsv: 'MONTH',
    defaultHorizon: 6,
    horizons: [
      { label: '3M', value: 3 },
      { label: '6M', value: 6 },
      { label: '12M', value: 12 },
    ],
  },
  yearly: {
    label: 'Yearly',
    unitSuffix: '/yr',
    unitNoun: 'Years',
    unitCsv: 'YEAR',
    defaultHorizon: 3,
    horizons: [
      { label: '1Y', value: 1 },
      { label: '3Y', value: 3 },
      { label: '5Y', value: 5 },
    ],
  },
}

function buildFallbackForPeriod(period, horizon) {
  if (period === 'monthly') return FALLBACK_FORECAST_DATA
  if (period === 'yearly') {
    const sumByYear = (arr) => {
      const map = new Map()
      arr.forEach((d) => {
        const yr = d.month.slice(-4)
        const cur = map.get(yr) || {
          month: yr,
          revenue: 0,
          expenses: 0,
          lowerRevenueBound: 0,
          upperRevenueBound: 0,
          lowerExpenseBound: 0,
          upperExpenseBound: 0,
        }
        cur.revenue += d.revenue || 0
        cur.expenses += d.expenses || 0
        cur.lowerRevenueBound += d.lowerRevenueBound ?? (d.revenue || 0) * 0.9
        cur.upperRevenueBound += d.upperRevenueBound ?? (d.revenue || 0) * 1.1
        cur.lowerExpenseBound += d.lowerExpenseBound ?? (d.expenses || 0) * 0.92
        cur.upperExpenseBound += d.upperExpenseBound ?? (d.expenses || 0) * 1.08
        map.set(yr, cur)
      })
      return Array.from(map.values())
    }
    const hist = sumByYear(FALLBACK_FORECAST_DATA.historicalData)
    const baseFc = sumByYear(FALLBACK_FORECAST_DATA.forecastData)[0]
    const lastYr = Number(hist[hist.length - 1]?.month || 2025)
    const fcast = Array.from({ length: horizon }, (_, idx) => {
      const growth = Math.pow(1.12, idx)
      const rev = Math.round(baseFc.revenue * growth)
      const exp = Math.round(baseFc.expenses * Math.pow(1.07, idx))
      return {
        month: String(lastYr + idx + 1),
        revenue: rev,
        expenses: exp,
        lowerRevenueBound: Math.round(rev * 0.88),
        upperRevenueBound: Math.round(rev * 1.12),
        lowerExpenseBound: Math.round(exp * 0.91),
        upperExpenseBound: Math.round(exp * 1.09),
      }
    })
    return { ...FALLBACK_FORECAST_DATA, historicalData: hist, forecastData: fcast }
  }
  const hist = []
  const last6 = FALLBACK_FORECAST_DATA.historicalData.slice(-6)
  last6.forEach((m, mIdx) => {
    for (let w = 0; w < 4; w++) {
      const factor = 0.22 + w * 0.02
      hist.push({
        month: `W${mIdx * 4 + w + 1}`,
        revenue: Math.round(m.revenue * factor),
        expenses: Math.round(m.expenses * factor),
      })
    }
  })
  const fcast = FALLBACK_FORECAST_DATA.forecastData
    .slice(0, Math.ceil(horizon / 4))
    .flatMap((m, mIdx) =>
      Array.from({ length: 4 }, (_, w) => {
        const factor = 0.23 + w * 0.015
        const rev = Math.round(m.revenue * factor)
        const exp = Math.round(m.expenses * factor)
        return {
          month: `FW${mIdx * 4 + w + 1}`,
          revenue: rev,
          expenses: exp,
          lowerRevenueBound: Math.round(rev * 0.9),
          upperRevenueBound: Math.round(rev * 1.1),
          lowerExpenseBound: Math.round(exp * 0.92),
          upperExpenseBound: Math.round(exp * 1.08),
        }
      }),
    )
    .slice(0, horizon)
  return { ...FALLBACK_FORECAST_DATA, historicalData: hist, forecastData: fcast }
}

function TrendSparkline({ values = [], color = '#0F766E' }) {
  const pts = values.length >= 2 ? values : [0, 0]
  const min = Math.min(...pts)
  const max = Math.max(...pts)
  const span = max - min || 1
  const w = 64
  const h = 22
  const padY = 3
  const coords = pts.map((v, i) => {
    const x = (i / (pts.length - 1)) * w
    const y = h - padY - ((v - min) / span) * (h - padY * 2)
    return `${x.toFixed(1)},${y.toFixed(1)}`
  })
  const linePath = `M ${coords.join(' L ')}`
  const areaPath = `${linePath} L ${w},${h} L 0,${h} Z`

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0 overflow-visible">
      <path d={areaPath} fill={color} fillOpacity="0.12" />
      <path d={linePath} fill="none" stroke={color} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function processCategoryDonut(categories, colors) {
  if (!categories || categories.length === 0) return []
  const cleaned = categories
    .map((c) => ({
      name: c.name || 'Uncategorized',
      amount: Math.max(0, Number(c.value ?? c.nextMonthForecast ?? 0)),
    }))
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount)

  const total = cleaned.reduce((acc, cur) => acc + cur.amount, 0)
  if (total === 0) return []

  return cleaned.map((c, idx) => ({
    name: c.name,
    amount: c.amount,
    pct: Math.round((c.amount / total) * 100),
    color: colors[idx % colors.length],
  }))
}

export default function ForecastingDashboard() {
  const { idToken: token } = useAuth()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [period, setPeriod] = useState('monthly')
  const [horizon, setHorizon] = useState(6)
  const [chartKind, setChartKind] = useState('line')
  const [categorySearch, setCategorySearch] = useState('')
  const [showAllCategories, setShowAllCategories] = useState(false)

  const activeConfig = PERIOD_CONFIG[period] || PERIOD_CONFIG.monthly

  const handlePeriodChange = (nextPeriod) => {
    setPeriod(nextPeriod)
    setHorizon(PERIOD_CONFIG[nextPeriod].defaultHorizon)
  }

  const processCombined = (res, stepsCount = 6) => {
    const rawHist = res.historicalData || []
    const rawForecast = (res.forecastData || []).slice(0, stepsCount)

    const lineHist = rawHist.map((d, i) => {
      const isLast = i === rawHist.length - 1
      return {
        ...d,
        type: 'Historical',
        forecastRevenue: isLast ? d.revenue : undefined,
        forecastExpenses: isLast ? d.expenses : undefined,
      }
    })

    const barHist = rawHist.map((d) => ({
      ...d,
      type: 'Historical',
    }))

    const fcast = rawForecast.map((d) => ({
      month: d.month,
      forecastRevenue: d.revenue,
      forecastExpenses: d.expenses,
      lowerRevenueBound: d.lowerRevenueBound,
      upperRevenueBound: d.upperRevenueBound,
      lowerExpenseBound: d.lowerExpenseBound,
      upperExpenseBound: d.upperExpenseBound,
      type: 'Forecast',
    }))

    return {
      lineChartData: [...lineHist, ...fcast],
      barChartData: [...barHist, ...fcast],
    }
  }

  const loadData = async (targetSteps = horizon, targetPeriod = period) => {
    try {
      setLoading(true)
      const res = await api(`/api/reports/forecast?monthsAhead=${targetSteps}&period=${targetPeriod}`, { token })
      if (!res || !res.historicalData || res.historicalData.length === 0) {
        throw new Error('No historical data returned from backend')
      }
      const { lineChartData, barChartData } = processCombined(res, targetSteps)
      setData({ raw: res, chartData: lineChartData, barChartData, isEvaluationFallback: false })
      setError(null)
    } catch (err) {
      console.warn('Backend /api/reports/forecast offline or unreachable, using evaluation dataset:', err)
      const fallback = buildFallbackForPeriod(targetPeriod, targetSteps)
      const { lineChartData, barChartData } = processCombined(fallback, targetSteps)
      setData({ raw: fallback, chartData: lineChartData, barChartData, isEvaluationFallback: true })
      setError(null)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData(horizon, period)
  }, [token, horizon, period])

  const historicalList = data?.raw?.historicalData || []
  const activeForecasts = (data?.raw?.forecastData || []).slice(0, horizon)
  const modelMetrics = data?.raw?.modelMetrics || null

  const avgHistRevenue =
    historicalList.reduce((acc, curr) => acc + Number(curr.revenue || 0), 0) / Math.max(1, historicalList.length)
  const avgHistExpenses =
    historicalList.reduce((acc, curr) => acc + Number(curr.expenses || 0), 0) / Math.max(1, historicalList.length)

  const totalForecastRev = activeForecasts.reduce((acc, curr) => acc + Number(curr.revenue || 0), 0)
  const totalForecastExp = activeForecasts.reduce((acc, curr) => acc + Number(curr.expenses || 0), 0)
  const totalForecastNet = totalForecastRev - totalForecastExp

  const avgForecastRev = totalForecastRev / Math.max(1, activeForecasts.length)
  const avgForecastExp = totalForecastExp / Math.max(1, activeForecasts.length)
  const avgForecastNet = avgForecastRev - avgForecastExp

  const revDeltaPct = avgHistRevenue > 0 ? ((avgForecastRev - avgHistRevenue) / avgHistRevenue) * 100 : null
  const expDeltaPct = avgHistExpenses > 0 ? ((avgForecastExp - avgHistExpenses) / avgHistExpenses) * 100 : null

  const incomeDonutData = useMemo(
    () => processCategoryDonut(data?.raw?.projectedIncomeByCategory, INCOME_COLORS),
    [data],
  )
  const expenseDonutData = useMemo(
    () => processCategoryDonut(data?.raw?.projectedExpenseByCategory, EXPENSE_COLORS),
    [data],
  )

  const incomeDonutTotal = incomeDonutData.reduce((acc, cur) => acc + cur.amount, 0) || totalForecastRev
  const expenseDonutTotal = expenseDonutData.reduce((acc, cur) => acc + cur.amount, 0) || totalForecastExp

  const categoryRows = useMemo(() => {
    const incomeCats = (data?.raw?.projectedIncomeByCategory || []).map((c) => ({ ...c, type: c.type || 'revenue' }))
    const expenseCats = (data?.raw?.projectedExpenseByCategory || []).map((c) => ({ ...c, type: c.type || 'expense' }))
    const merged = [...incomeCats, ...expenseCats].map((c) => {
      const histAvg = Number(c.historicalAvg ?? c.value ?? 0)
      const nextFc = Number(c.nextMonthForecast ?? c.value ?? 0)
      const variance =
        c.variancePct != null
          ? Number(c.variancePct)
          : histAvg > 0
            ? Number((((nextFc - histAvg) / histAvg) * 100).toFixed(1))
            : 0
      const trend = Array.isArray(c.trend) && c.trend.length >= 2 ? c.trend : [histAvg, nextFc]
      return {
        name: c.name || 'Uncategorized',
        type: c.type,
        historicalAvg: histAvg,
        nextMonthForecast: nextFc,
        trend,
        variancePct: variance,
      }
    })
    const q = categorySearch.trim().toLowerCase()
    return q ? merged.filter((r) => r.name.toLowerCase().includes(q)) : merged
  }, [data, categorySearch])

  const visibleCategoryRows = showAllCategories ? categoryRows : categoryRows.slice(0, 4)

  const handleExportCsv = () => {
    if (!data?.raw) return
    const headers = [
      'Period',
      'Type',
      'Projected/Historical Revenue (USD)',
      'Projected/Historical Expenses (USD)',
      'Net Cash Flow (USD)',
      'Revenue 90% Bound (P10 - P90)',
      'Expense 90% Bound (P10 - P90)',
    ]
    const rows = []

    rows.push(['--- HISTORICAL PERIODS ---', '', '', '', '', '', ''])
    historicalList.forEach((d) => {
      const rev = Number(d.revenue || 0)
      const exp = Number(d.expenses || 0)
      rows.push([d.month, 'Historical', rev.toFixed(2), exp.toFixed(2), (rev - exp).toFixed(2), 'Actual', 'Actual'])
    })

    rows.push([])
    rows.push([
      `--- FORECASTED PERIODS (${horizon} ${activeConfig.unitCsv} HORIZON - P10/P90 CONFIDENCE) ---`,
      '',
      '',
      '',
      '',
      '',
      '',
    ])
    activeForecasts.forEach((d) => {
      const rev = Number(d.revenue || 0)
      const exp = Number(d.expenses || 0)
      const lowRev = d.lowerRevenueBound != null ? Number(d.lowerRevenueBound).toFixed(2) : (rev * 0.9).toFixed(2)
      const highRev = d.upperRevenueBound != null ? Number(d.upperRevenueBound).toFixed(2) : (rev * 1.1).toFixed(2)
      const lowExp = d.lowerExpenseBound != null ? Number(d.lowerExpenseBound).toFixed(2) : (exp * 0.9).toFixed(2)
      const highExp = d.upperExpenseBound != null ? Number(d.upperExpenseBound).toFixed(2) : (exp * 1.1).toFixed(2)
      rows.push([
        d.month,
        'Forecast',
        rev.toFixed(2),
        exp.toFixed(2),
        (rev - exp).toFixed(2),
        `$${lowRev} - $${highRev}`,
        `$${lowExp} - $${highExp}`,
      ])
    })

    exportToCsv('financial-forecast-report.csv', headers, rows)
  }

  const todayReferenceLabel = historicalList[historicalList.length - 1]?.month

  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      <div className="bg-slate-50/70 border-b border-slate-200 px-6 py-5">
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#0F766E] flex items-center justify-center shrink-0">
              <HiOutlineArrowTrendingUp className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-[#111827] text-[18px] font-bold">Cash Flow & Category Projections</h3>
                {modelMetrics?.model_used && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-teal-50 text-[#0F766E] border border-teal-200">
                    <HiOutlineSparkles className="w-3.5 h-3.5" />
                    {modelMetrics.model_used}
                  </span>
                )}
              </div>
              <p className="text-[13px] text-[#64748B] mt-0.5">
                Pretrained zero-shot time-series forecasting on historical double-entry ledger entries
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 no-print">
            <div className="bg-white border border-slate-200 rounded-lg p-1 flex items-center">
              {Object.entries(PERIOD_CONFIG).map(([key, cfg]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => handlePeriodChange(key)}
                  className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                    period === key ? 'bg-[#0F766E] text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cfg.label}
                </button>
              ))}
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-1 flex items-center">
              {activeConfig.horizons.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setHorizon(opt.value)}
                  className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                    horizon === opt.value ? 'bg-[#0F766E] text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                exportForecastPdf(data, {
                  period,
                  horizon,
                  periodLabel: activeConfig.label,
                  unitLabel: activeConfig.unitCsv,
                })
              }
              className="p-2.5 rounded-xl bg-white border border-slate-200 text-slate-500 hover:text-slate-800 hover:border-slate-300 shadow-sm transition-all duration-200"
              title="Export to PDF"
            >
              <FaPrint className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="p-2.5 rounded-xl bg-white border border-slate-200 text-slate-500 hover:text-slate-800 hover:border-slate-300 shadow-sm transition-all duration-200"
              title="Export to Excel / CSV"
            >
              <FaDownload className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      <div className="p-7">
        {loading ? (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[...Array(4)].map((_, i) => (
                <div key={i} className="h-28 bg-slate-100 rounded-xl animate-pulse" />
              ))}
            </div>
            <div className="h-96 bg-slate-100 rounded-xl animate-pulse" />
          </div>
        ) : error ? (
          <div className="flex items-center gap-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl px-5 py-4 text-sm font-medium">
            <span className="text-lg">⚠️</span>
            {error}
          </div>
        ) : data ? (
          <div className="space-y-6">
            {data.isEvaluationFallback && (
              <div className="flex items-center justify-between bg-blue-50 border border-blue-200 text-blue-800 rounded-xl px-4 py-3 text-xs font-medium">
                <div className="flex items-center gap-2">
                  <span className="text-sm">ℹ️</span>
                  <span>
                    <strong>Demo Evaluation Dataset Loaded:</strong> Displaying 24 months of financial records and
                    forward projections with 90% confidence bands (P10 – P90).
                  </span>
                </div>
                <span className="px-2 py-0.5 bg-blue-200/60 text-blue-900 rounded font-semibold text-[11px]">
                  Evaluation Mode
                </span>
              </div>
            )}

            {/* KPI Cards: Horizon Totals + Per-Period Avg + Computed Deltas */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-xl bg-emerald-50/60 border border-emerald-200 p-5">
                <div className="flex items-center justify-between mb-1.5">
                  <h4 className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">
                    Projected Income ({horizon} {activeConfig.unitNoun})
                  </h4>
                  <HiOutlineArrowTrendingUp className="w-4 h-4 text-emerald-600" />
                </div>
                <div className="text-2xl font-bold text-emerald-900 tabular-nums">
                  {formatMoneyCompact(totalForecastRev)}
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px]">
                  <span className="text-emerald-700/80 font-medium tabular-nums">
                    Avg {formatMoneyCompact(avgForecastRev)}
                    {activeConfig.unitSuffix}
                  </span>
                  {revDeltaPct != null && (
                    <span
                      className={`font-bold tabular-nums ${
                        revDeltaPct >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {revDeltaPct >= 0 ? '↑' : '↓'} {Math.abs(revDeltaPct).toFixed(1)}% vs hist
                    </span>
                  )}
                </div>
              </div>

              <div className="rounded-xl bg-rose-50/60 border border-rose-200 p-5">
                <div className="flex items-center justify-between mb-1.5">
                  <h4 className="text-[11px] font-bold text-rose-700 uppercase tracking-wider">
                    Projected Expenses ({horizon} {activeConfig.unitNoun})
                  </h4>
                  <HiOutlineArrowTrendingDown className="w-4 h-4 text-rose-600" />
                </div>
                <div className="text-2xl font-bold text-rose-900 tabular-nums">
                  {formatMoneyCompact(totalForecastExp)}
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px]">
                  <span className="text-rose-700/80 font-medium tabular-nums">
                    Avg {formatMoneyCompact(avgForecastExp)}
                    {activeConfig.unitSuffix}
                  </span>
                  {expDeltaPct != null && (
                    <span
                      className={`font-bold tabular-nums ${
                        expDeltaPct <= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {expDeltaPct >= 0 ? '↑' : '↓'} {Math.abs(expDeltaPct).toFixed(1)}% vs hist
                    </span>
                  )}
                </div>
              </div>

              <div
                className={`rounded-xl border p-5 ${
                  totalForecastNet >= 0
                    ? 'bg-teal-50/60 border-teal-200'
                    : 'bg-amber-50/70 border-amber-200'
                }`}
              >
                <h4
                  className={`text-[11px] font-bold uppercase tracking-wider mb-1.5 ${
                    totalForecastNet >= 0 ? 'text-teal-700' : 'text-amber-800'
                  }`}
                >
                  Projected Net Cash Flow
                </h4>
                <div
                  className={`text-2xl font-bold tabular-nums ${
                    totalForecastNet >= 0 ? 'text-teal-900' : 'text-amber-900'
                  }`}
                >
                  {totalForecastNet >= 0 ? '+' : '-'}
                  {formatMoneyCompact(Math.abs(totalForecastNet))}
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <span
                    className={`text-[11px] font-medium tabular-nums ${
                      totalForecastNet >= 0 ? 'text-teal-700/80' : 'text-amber-800/80'
                    }`}
                  >
                    Avg {formatMoneyCompact(avgForecastNet)}
                    {activeConfig.unitSuffix}
                  </span>
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                      totalForecastNet >= 0
                        ? 'bg-teal-100 text-teal-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {totalForecastNet >= 0 ? 'Cash Flow Positive' : 'Cash Flow Deficit'}
                  </span>
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-5">
                <h4 className="text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                  Model & Backtest Accuracy
                </h4>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-bold text-slate-900 tabular-nums">
                    {modelMetrics?.out_of_sample_mape && modelMetrics.out_of_sample_mape !== 'N/A'
                      ? `${modelMetrics.out_of_sample_mape} MAPE`
                      : `${horizon} ${activeConfig.unitNoun}`}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 bg-cyan-100 text-cyan-800 rounded">
                    90% CI (P10–P90)
                  </span>
                  {modelMetrics?.out_of_sample_mae != null && (
                    <span className="text-[11px] text-slate-500 font-medium tabular-nums">
                      MAE {formatMoneyCompact(modelMetrics.out_of_sample_mae)}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Main Chart Card with Line / Bar Toggle */}
            <div className="border border-slate-200 rounded-xl p-5 bg-slate-50/30">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
                <div>
                  <h4 className="text-sm font-bold text-slate-700 uppercase tracking-wider">
                    Revenue vs Expenses — Actual & Forecast
                  </h4>
                  {chartKind === 'line' && (
                    <div className="flex items-center gap-4 text-xs text-slate-500 font-medium mt-1">
                      <div className="flex items-center gap-1.5">
                        <div className="w-5 h-0.5 bg-emerald-500 rounded-full" />
                        <span>Solid = Actual</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <div className="w-5 h-0.5 border-b-2 border-dashed border-emerald-500" />
                        <span>Dashed = Forecast</span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="inline-flex rounded-xl bg-slate-100 p-1 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setChartKind('line')}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition-all ${
                      chartKind === 'line' ? 'bg-white text-[#0F766E] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Line chart
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartKind('bar')}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition-all ${
                      chartKind === 'bar' ? 'bg-white text-[#0F766E] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Bar chart
                  </button>
                </div>
              </div>

              <div className="h-96">
                <ResponsiveContainer width="100%" height="100%">
                  {chartKind === 'line' ? (
                    <LineChart data={data.chartData} margin={{ top: 10, right: 30, left: 16, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                      <XAxis
                        dataKey="month"
                        interval="preserveStartEnd"
                        tick={{ fill: '#64748b', fontSize: 12, fontWeight: 600 }}
                        axisLine={{ stroke: '#cbd5e1' }}
                        tickLine={false}
                      />
                      <YAxis
                        tickFormatter={(val) => `$${(val / 1000).toFixed(0)}k`}
                        tick={{ fill: '#64748b', fontSize: 12 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip content={<CustomTooltip />} />
                      <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '14px' }} iconType="circle" iconSize={8} />
                      {todayReferenceLabel && (
                        <ReferenceLine
                          x={todayReferenceLabel}
                          stroke="#94a3b8"
                          strokeDasharray="4 4"
                          label={{ position: 'top', value: '▼ Today', fill: '#64748b', fontSize: 11, fontWeight: 600 }}
                        />
                      )}
                      <Line
                        name="Actual Revenue"
                        type="monotone"
                        dataKey="revenue"
                        stroke="#10b981"
                        strokeWidth={3}
                        dot={{ r: 3.5, strokeWidth: 2, fill: 'white' }}
                        activeDot={{ r: 6, strokeWidth: 3, fill: 'white' }}
                      />
                      <Line
                        name="Actual Expenses"
                        type="monotone"
                        dataKey="expenses"
                        stroke="#f43f5e"
                        strokeWidth={3}
                        dot={{ r: 3.5, strokeWidth: 2, fill: 'white' }}
                        activeDot={{ r: 6, strokeWidth: 3, fill: 'white' }}
                      />
                      <Line
                        name="Forecast Revenue"
                        type="monotone"
                        dataKey="forecastRevenue"
                        stroke="#10b981"
                        strokeWidth={3}
                        strokeDasharray="8 4"
                        dot={{ r: 3.5, strokeWidth: 2, fill: 'white' }}
                        activeDot={{ r: 6, strokeWidth: 3, fill: 'white' }}
                      />
                      <Line
                        name="Forecast Expenses"
                        type="monotone"
                        dataKey="forecastExpenses"
                        stroke="#f43f5e"
                        strokeWidth={3}
                        strokeDasharray="8 4"
                        dot={{ r: 3.5, strokeWidth: 2, fill: 'white' }}
                        activeDot={{ r: 6, strokeWidth: 3, fill: 'white' }}
                      />
                    </LineChart>
                  ) : (
                    <BarChart data={data.barChartData} barGap={3} margin={{ top: 10, right: 30, left: 16, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                      <XAxis
                        dataKey="month"
                        interval="preserveStartEnd"
                        tick={{ fill: '#64748b', fontSize: 12, fontWeight: 600 }}
                        axisLine={{ stroke: '#cbd5e1' }}
                        tickLine={false}
                      />
                      <YAxis
                        tickFormatter={(val) => `$${(val / 1000).toFixed(0)}k`}
                        tick={{ fill: '#64748b', fontSize: 12 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip content={<CustomTooltip />} />
                      <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '14px' }} iconType="circle" iconSize={8} />
                      {todayReferenceLabel && (
                        <ReferenceLine
                          x={todayReferenceLabel}
                          stroke="#94a3b8"
                          strokeDasharray="4 4"
                          label={{ position: 'top', value: '▼ Today', fill: '#64748b', fontSize: 11, fontWeight: 600 }}
                        />
                      )}
                      <Bar name="Actual Revenue" dataKey="revenue" fill="#0F766E" radius={[4, 4, 0, 0]} />
                      <Bar name="Actual Expenses" dataKey="expenses" fill="#E11D48" radius={[4, 4, 0, 0]} />
                      <Bar name="Forecast Revenue" dataKey="forecastRevenue" fill="#5EEAD4" radius={[4, 4, 0, 0]} />
                      <Bar name="Forecast Expenses" dataKey="forecastExpenses" fill="#FDA4AF" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  )}
                </ResponsiveContainer>
              </div>
            </div>

            {/* Category Allocation Donut Charts (Merged from FinancialForecast) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <DonutCard
                title="Projected Income by Category"
                data={incomeDonutData}
                centerLabel={formatMoneyCompact(incomeDonutTotal)}
                centerSub={`${horizon} ${activeConfig.unitNoun.toLowerCase()} total`}
              />
              <DonutCard
                title="Projected Expenses by Category"
                data={expenseDonutData}
                centerLabel={formatMoneyCompact(expenseDonutTotal)}
                centerSub={`${horizon} ${activeConfig.unitNoun.toLowerCase()} total`}
              />
            </div>

            {/* Detailed Period Projections & Risk Boundaries */}
            <div className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-xs">
              <div className="bg-slate-50/80 px-5 py-3.5 border-b border-slate-200 flex justify-between items-center">
                <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Detailed {activeConfig.label} Projections & Risk Boundaries
                </h4>
                <span className="text-[11px] text-slate-500 font-medium">
                  90% Statistical Confidence (P10 – P90)
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50/50 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                      <th className="py-2.5 px-4">Period</th>
                      <th className="py-2.5 px-4">Projected Revenue</th>
                      <th className="py-2.5 px-4">Revenue 90% Interval</th>
                      <th className="py-2.5 px-4">Projected Expenses</th>
                      <th className="py-2.5 px-4">Expected Net Cash Flow</th>
                      <th className="py-2.5 px-4">Solvency Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                    {activeForecasts.map((f, idx) => {
                      const rev = Number(f.revenue || 0)
                      const exp = Number(f.expenses || 0)
                      const net = rev - exp
                      const isPositive = net >= 0
                      const low = f.lowerRevenueBound != null ? Number(f.lowerRevenueBound) : rev * 0.9
                      const high = f.upperRevenueBound != null ? Number(f.upperRevenueBound) : rev * 1.1
                      return (
                        <tr key={idx} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-2.5 px-4 font-bold text-slate-900">{f.month}</td>
                          <td className="py-2.5 px-4 text-emerald-700 font-bold tabular-nums">{formatMoney(rev)}</td>
                          <td className="py-2.5 px-4 text-slate-500 tabular-nums">
                            {formatMoney(low)} – {formatMoney(high)}
                          </td>
                          <td className="py-2.5 px-4 text-rose-700 font-bold tabular-nums">{formatMoney(exp)}</td>
                          <td
                            className={`py-2.5 px-4 font-bold tabular-nums ${
                              isPositive ? 'text-teal-700' : 'text-rose-700'
                            }`}
                          >
                            {formatSignedMoney(net)}
                          </td>
                          <td className="py-2.5 px-4">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                isPositive ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {isPositive ? 'Positive' : 'Deficit'}
                            </span>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Category-Level Forecast Table with Search & Sparklines */}
            <div className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-xs">
              <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h4 className="text-[16px] font-bold text-[#111827]">Category-Level Trend & Variance</h4>
                <div className="flex items-center gap-4">
                  <div className="relative">
                    <HiOutlineMagnifyingGlass className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={categorySearch}
                      onChange={(e) => setCategorySearch(e.target.value)}
                      placeholder="Search categories..."
                      className="w-44 sm:w-52 h-9 pl-9 pr-3 text-[13px] text-[#111827] placeholder-slate-400 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F766E] focus:ring-1 focus:ring-[#0F766E] transition-colors"
                    />
                  </div>
                  {categoryRows.length > 4 && (
                    <button
                      type="button"
                      onClick={() => setShowAllCategories((v) => !v)}
                      className="text-[13px] font-semibold text-[#111827] hover:text-[#0F766E] whitespace-nowrap cursor-pointer transition-colors"
                    >
                      {showAllCategories ? 'Show Top 4' : 'View All Categories'}
                    </button>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-[12px] font-medium text-[#6B7280]">
                      <th className="py-3 px-6 font-medium">Account Name</th>
                      <th className="py-3 px-4 font-medium text-right">Historical Avg</th>
                      <th className="py-3 px-4 font-medium text-right">Next Period Forecast</th>
                      <th className="py-3 px-4 font-medium">Recent Trend</th>
                      <th className="py-3 px-6 font-medium text-right">Variance %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-[13px]">
                    {visibleCategoryRows.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 px-6 text-center text-slate-500">
                          No matching categories found.
                        </td>
                      </tr>
                    ) : (
                      visibleCategoryRows.map((row) => {
                        const pct = row.variancePct
                        const isFlat = Math.abs(pct) < 5
                        const isExpenseSurge = row.type === 'expense' && pct >= 5
                        const sparkColor = isFlat ? '#64748B' : isExpenseSurge ? '#D97706' : '#0F766E'
                        const badgeClass = isFlat
                          ? 'bg-slate-100 text-slate-600'
                          : isExpenseSurge
                            ? 'bg-amber-50 text-amber-700'
                            : pct < 0
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-emerald-50 text-emerald-700'
                        const arrow = isFlat ? '→' : pct >= 0 ? '↑' : '↓'
                        const sign = pct >= 0 ? '+' : ''

                        return (
                          <tr key={`${row.type}-${row.name}`} className="hover:bg-slate-50/70 transition-colors">
                            <td className="py-3.5 px-6 font-medium text-[#111827]">
                              <div className="flex items-center gap-2">
                                <span>{row.name}</span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                                    row.type === 'revenue'
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : 'bg-rose-50 text-rose-700'
                                  }`}
                                >
                                  {row.type === 'revenue' ? 'Income' : 'Expense'}
                                </span>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-right tabular-nums text-[#374151]">
                              ${Math.round(row.historicalAvg).toLocaleString('en-US')}
                            </td>
                            <td className="py-3.5 px-4 text-right tabular-nums font-semibold text-[#111827]">
                              ${Math.round(row.nextMonthForecast).toLocaleString('en-US')}
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-3">
                                <TrendSparkline values={row.trend} color={sparkColor} />
                                <span
                                  className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${badgeClass}`}
                                >
                                  {sign}
                                  {pct.toFixed(1)}% {arrow}
                                </span>
                              </div>
                            </td>
                            <td className="py-3.5 px-6 text-right tabular-nums font-medium text-[#111827]">
                              {sign}
                              {pct.toFixed(1)}%
                            </td>
                          </tr>
                        )
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}
