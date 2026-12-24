import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

const DEFAULT_PALETTE = ['#0F766E', '#F59E0B', '#3B82F6', '#8B5CF6', '#EC4899', '#10B981']

function formatMoneyAxis(v) {
  const num = Number(v || 0)
  if (Math.abs(num) >= 1000) {
    return `$${(num / 1000).toFixed(num % 1000 === 0 ? 0 : 1)}k`
  }
  return `$${num}`
}

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-white/95 px-3 py-2.5 shadow-lg backdrop-blur-sm">
      {label ? <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-[#6B7280]">{label}</p> : null}
      {payload.map((entry, idx) => (
        <div key={idx} className="flex items-center justify-between gap-4 text-[12px] py-0.5">
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: entry.color || entry.payload?.fill || '#0F766E' }} />
            <span className="font-medium text-[#374151]">{entry.name}:</span>
          </div>
          <span className="font-bold tabular-nums text-[#111827]">
            ${Number(entry.value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
        </div>
      ))}
    </div>
  )
}

export default function ChatChart({ chart }) {
  if (!chart || !Array.isArray(chart.data) || chart.data.length === 0) return null

  const {
    type = 'bar',
    title,
    subtitle,
    xKey = 'name',
    series = [{ key: 'value', label: 'Amount', color: '#0F766E' }],
    data = [],
  } = chart

  return (
    <div className="mt-3 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB]/60 p-3.5">
      {(title || subtitle) && (
        <div className="mb-2.5">
          {title && <h4 className="text-[13px] font-bold text-[#111827] leading-snug">{title}</h4>}
          {subtitle && <p className="text-[11px] text-[#6B7280] mt-0.5">{subtitle}</p>}
        </div>
      )}

      <div className="h-[200px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          {type === 'pie' ? (
            <PieChart>
              <Pie
                data={data}
                dataKey={series[0]?.key || 'value'}
                nameKey={xKey}
                cx="50%"
                cy="50%"
                innerRadius={42}
                outerRadius={72}
                paddingAngle={2}
              >
                {data.map((_, i) => (
                  <Cell key={i} fill={DEFAULT_PALETTE[i % DEFAULT_PALETTE.length]} />
                ))}
              </Pie>
              <Tooltip content={<ChartTooltip />} />
              <Legend wrapperStyle={{ fontSize: '11px' }} iconType="circle" iconSize={8} />
            </PieChart>
          ) : type === 'area' ? (
            <AreaChart data={data} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
              <XAxis dataKey={xKey} tick={{ fill: '#6B7280', fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tickFormatter={formatMoneyAxis} tick={{ fill: '#6B7280', fontSize: 11 }} axisLine={false} tickLine={false} width={48} />
              <Tooltip content={<ChartTooltip />} />
              {series.length > 1 && <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }} iconType="circle" iconSize={8} />}
              {series.map((s, idx) => {
                const color = s.color || DEFAULT_PALETTE[idx % DEFAULT_PALETTE.length]
                return (
                  <Area
                    key={s.key}
                    type="monotone"
                    dataKey={s.key}
                    name={s.label || s.key}
                    stroke={color}
                    strokeWidth={2}
                    fill={color}
                    fillOpacity={0.14}
                  />
                )
              })}
            </AreaChart>
          ) : type === 'line' ? (
            <LineChart data={data} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
              <XAxis dataKey={xKey} tick={{ fill: '#6B7280', fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tickFormatter={formatMoneyAxis} tick={{ fill: '#6B7280', fontSize: 11 }} axisLine={false} tickLine={false} width={48} />
              <Tooltip content={<ChartTooltip />} />
              {series.length > 1 && <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }} iconType="circle" iconSize={8} />}
              {series.map((s, idx) => (
                <Line
                  key={s.key}
                  type="monotone"
                  dataKey={s.key}
                  name={s.label || s.key}
                  stroke={s.color || DEFAULT_PALETTE[idx % DEFAULT_PALETTE.length]}
                  strokeWidth={2.25}
                  dot={{ r: 3 }}
                />
              ))}
            </LineChart>
          ) : (
            <BarChart data={data} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
              <XAxis dataKey={xKey} tick={{ fill: '#6B7280', fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tickFormatter={formatMoneyAxis} tick={{ fill: '#6B7280', fontSize: 11 }} axisLine={false} tickLine={false} width={48} />
              <Tooltip content={<ChartTooltip />} />
              {series.length > 1 && <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }} iconType="circle" iconSize={8} />}
              {series.map((s, idx) => (
                <Bar
                  key={s.key}
                  dataKey={s.key}
                  name={s.label || s.key}
                  fill={s.color || DEFAULT_PALETTE[idx % DEFAULT_PALETTE.length]}
                  radius={[5, 5, 0, 0]}
                  maxBarSize={36}
                />
              ))}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  )
}
