import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import DashboardLayout from '../../components/DashboardLayout'
import { useAuth } from '../../context/AuthContext'
import ProfitLossReport from '../../components/reports/ProfitLossReport'
import BalanceSheetReport from '../../components/reports/BalanceSheetReport'
import AgingReport from '../../components/reports/AgingReport'
import ExpenseDashboard from '../../components/reports/ExpenseDashboard'
import ForecastingDashboard from '../../components/reports/ForecastingDashboard'
import {
  HiOutlineChartBar,
  HiOutlineBanknotes,
  HiOutlineClock,
  HiOutlineReceiptPercent,
  HiOutlinePresentationChartLine,
  HiOutlineArrowTrendingUp,
} from 'react-icons/hi2'

export default function FinancialReports() {
  const { me } = useAuth()
  const [activeTab, setActiveTab] = useState('pl')

  if (me && me.role !== 'ADMIN' && me.role !== 'SUPER_ADMIN') {
    return <Navigate to="/" replace />
  }

  const tabs = [
    { id: 'pl', label: 'Profit & Loss', icon: HiOutlineChartBar, activeClass: 'bg-emerald-600 text-white' },
    { id: 'bs', label: 'Balance Sheet', icon: HiOutlineBanknotes, activeClass: 'bg-blue-600 text-white' },
    { id: 'ar', label: 'A/R Aging', icon: HiOutlineClock, activeClass: 'bg-amber-600 text-white' },
    { id: 'ap', label: 'A/P Aging', icon: HiOutlineReceiptPercent, activeClass: 'bg-rose-600 text-white' },
    { id: 'exp', label: 'Expense Analysis', icon: HiOutlinePresentationChartLine, activeClass: 'bg-violet-600 text-white' },
    { id: 'forecast', label: 'Forecasting', icon: HiOutlineArrowTrendingUp, activeClass: 'bg-cyan-600 text-white' },
  ]

  const activeTabData = tabs.find(t => t.id === activeTab)

  return (
    <DashboardLayout activeNav="reports">
      <div className="space-y-5">
        {/* Header */}
        <div>
          <h2 className="text-[#111827] text-[28px] font-bold tracking-tight">Financial Reports</h2>
          <p className="mt-1 text-[15px] font-medium text-[#64748B]">
            Financial statements, aging schedules, expense breakdowns, and forecasts.
          </p>
        </div>

        {/* Tab Navigation */}
        <div className="bg-white rounded-xl p-1.5 border border-slate-200 overflow-x-auto">
          <nav className="flex gap-1" aria-label="Report tabs">
            {tabs.map((tab) => {
              const Icon = tab.icon
              const isActive = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`
                    flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg whitespace-nowrap
                    transition-colors duration-150
                    ${isActive
                      ? tab.activeClass
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }
                  `}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                </button>
              )
            })}
          </nav>
        </div>

        {/* Report Content */}
        <div key={activeTab}>
          {activeTab === 'pl' && <ProfitLossReport />}
          {activeTab === 'bs' && <BalanceSheetReport />}
          {activeTab === 'ar' && <AgingReport type="AR" />}
          {activeTab === 'ap' && <AgingReport type="AP" />}
          {activeTab === 'exp' && <ExpenseDashboard />}
          {activeTab === 'forecast' && <ForecastingDashboard />}
        </div>
      </div>
    </DashboardLayout>
  )
}
