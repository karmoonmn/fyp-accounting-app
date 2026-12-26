import { Navigate } from 'react-router-dom'
import DashboardLayout from '../components/DashboardLayout'
import ForecastingDashboard from '../components/reports/ForecastingDashboard'
import { useAuth } from '../context/AuthContext'

export default function FinancialForecast() {
  const { me } = useAuth()

  if (me && me.role !== 'ADMIN' && me.role !== 'SUPER_ADMIN') {
    return <Navigate to="/" replace />
  }

  return (
    <DashboardLayout activeNav="analytics">
      <div className="space-y-5">
        <div>
          <h2 className="text-[#111827] text-[28px] font-bold tracking-tight">Financial Forecast</h2>
          <p className="mt-1 text-[15px] font-medium text-[#64748B]">
            AI-powered cash flow predictions, confidence intervals, and category breakdowns.
          </p>
        </div>
        <ForecastingDashboard />
      </div>
    </DashboardLayout>
  )
}
