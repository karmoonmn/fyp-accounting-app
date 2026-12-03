import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'

const formatMoney = (val) => {
  const num = Number(val ?? 0)
  const abs = Math.abs(num)
  const formatted = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(abs)
  return num < 0 ? `-${formatted}` : formatted
}

const formatTimestamp = () => {
  return new Date().toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/**
 * Creates a styled jsPDF document with a consistent header, summary cards,
 * section headers, autoTable wrapper, and page-numbered footer.
 */
function createReportPdf({
  title,
  subtitle,
  meta = [],
  accentRgb = [15, 118, 110],
  orientation = 'portrait',
}) {
  const doc = new jsPDF({ orientation, unit: 'pt', format: 'a4' })
  const pageWidth = doc.internal.pageSize.getWidth()
  const margin = 40
  const contentWidth = pageWidth - margin * 2

  // Top accent bar
  doc.setFillColor(...accentRgb)
  doc.rect(0, 0, pageWidth, 8, 'F')

  // Brand label
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(...accentRgb)
  doc.text('FINANCIAL REPORT', margin, 30)

  // Generated timestamp (right-aligned)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.5)
  doc.setTextColor(100, 116, 139)
  doc.text(`Generated: ${formatTimestamp()}`, pageWidth - margin, 30, { align: 'right' })

  // Main Title
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(18)
  doc.setTextColor(15, 23, 42)
  doc.text(title, margin, 50)

  let cursorY = 64

  // Subtitle
  if (subtitle) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(10)
    doc.setTextColor(71, 85, 105)
    doc.text(subtitle, margin, cursorY)
    cursorY += 16
  }

  // Metadata row
  if (meta.length > 0) {
    doc.setFontSize(8.5)
    let metaX = margin
    meta.forEach(({ label, value }) => {
      doc.setFont('helvetica', 'bold')
      doc.setTextColor(71, 85, 105)
      const labelText = `${label}: `
      doc.text(labelText, metaX, cursorY)
      metaX += doc.getTextWidth(labelText)

      doc.setFont('helvetica', 'normal')
      doc.setTextColor(15, 23, 42)
      const valText = `${value}   `
      doc.text(valText, metaX, cursorY)
      metaX += doc.getTextWidth(valText) + 6
    })
    cursorY += 12
  }

  // Divider line
  doc.setDrawColor(226, 232, 240)
  doc.setLineWidth(1)
  doc.line(margin, cursorY, pageWidth - margin, cursorY)
  cursorY += 16

  const ensureSpace = (neededHeight) => {
    const pageHeight = doc.internal.pageSize.getHeight()
    if (cursorY + neededHeight > pageHeight - 50) {
      doc.addPage()
      cursorY = 40
    }
  }

  const addSummaryCards = (cards) => {
    if (!cards || cards.length === 0) return
    const gap = 10
    const cardWidth = (contentWidth - gap * (cards.length - 1)) / cards.length
    const cardHeight = 46
    ensureSpace(cardHeight + 14)

    cards.forEach((card, idx) => {
      const x = margin + idx * (cardWidth + gap)
      const bg = card.bgRgb || [248, 250, 252]
      const border = card.borderRgb || [226, 232, 240]
      const valColor = card.valueRgb || [15, 23, 42]

      doc.setFillColor(...bg)
      doc.setDrawColor(...border)
      doc.setLineWidth(0.75)
      doc.roundedRect(x, cursorY, cardWidth, cardHeight, 4, 4, 'FD')

      doc.setFont('helvetica', 'bold')
      doc.setFontSize(7.5)
      doc.setTextColor(100, 116, 139)
      doc.text(String(card.label).toUpperCase(), x + 10, cursorY + 16, {
        maxWidth: cardWidth - 20,
      })

      doc.setFont('helvetica', 'bold')
      doc.setFontSize(12)
      doc.setTextColor(...valColor)
      doc.text(String(card.value), x + 10, cursorY + 35, {
        maxWidth: cardWidth - 20,
      })
    })

    cursorY += cardHeight + 18
  }

  const addSectionTitle = (sectionTitle, barRgb = accentRgb) => {
    ensureSpace(28)
    doc.setFillColor(...barRgb)
    doc.rect(margin, cursorY - 9, 3, 12, 'F')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(11)
    doc.setTextColor(15, 23, 42)
    doc.text(sectionTitle, margin + 9, cursorY)
    cursorY += 8
  }

  const addTable = ({ head, body, foot, columnStyles = {}, headFillRgb = accentRgb, didParseCell }) => {
    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin, bottom: 45 },
      head,
      body,
      foot,
      showFoot: foot ? 'lastPage' : 'never',
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        cellPadding: { top: 5, right: 7, bottom: 5, left: 7 },
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.5,
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: headFillRgb,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8.5,
      },
      footStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        fontSize: 9,
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      columnStyles,
      didParseCell: (hookData) => {
        const colAlign = columnStyles[hookData.column.index]?.halign
        if (colAlign && (hookData.section === 'foot' || hookData.section === 'head')) {
          hookData.cell.styles.halign = colAlign
        }
        if (didParseCell) {
          didParseCell(hookData)
        }
      },
    })

    cursorY = (doc.lastAutoTable?.finalY ?? cursorY) + 16
  }

  const addHighlightBanner = (label, value, { bgRgb, borderRgb, textRgb }) => {
    ensureSpace(38)
    doc.setFillColor(...bgRgb)
    doc.setDrawColor(...borderRgb)
    doc.setLineWidth(1)
    doc.roundedRect(margin, cursorY, contentWidth, 30, 4, 4, 'FD')

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10.5)
    doc.setTextColor(...textRgb)
    doc.text(label, margin + 12, cursorY + 19)
    doc.text(value, pageWidth - margin - 12, cursorY + 19, { align: 'right' })

    cursorY += 42
  }

  const save = (filename) => {
    const totalPages = doc.getNumberOfPages()
    const pageHeight = doc.internal.pageSize.getHeight()

    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i)
      doc.setDrawColor(226, 232, 240)
      doc.setLineWidth(0.5)
      doc.line(margin, pageHeight - 32, pageWidth - margin, pageHeight - 32)

      doc.setFont('helvetica', 'normal')
      doc.setFontSize(8)
      doc.setTextColor(148, 163, 184)
      doc.text('Confidential — Accounting Statement', margin, pageHeight - 19)
      doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, pageHeight - 19, { align: 'right' })
    }

    doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`)
  }

  return {
    doc,
    addSummaryCards,
    addSectionTitle,
    addTable,
    addHighlightBanner,
    save,
  }
}

export function exportProfitLossPdf(data, { startDate, endDate }) {
  if (!data) return
  const pdf = createReportPdf({
    title: 'Profit & Loss Statement',
    subtitle: 'Operating income and expenses over the selected period',
    meta: [
      { label: 'Period', value: data.period || `${startDate} to ${endDate}` },
      { label: 'Currency', value: 'USD' },
    ],
    accentRgb: [15, 118, 110],
  })

  const netProfit = data.netProfit || 0
  pdf.addSummaryCards([
    {
      label: 'Total Revenue',
      value: formatMoney(data.totalRevenue),
      bgRgb: [236, 253, 245],
      borderRgb: [167, 243, 208],
      valueRgb: [6, 95, 70],
    },
    {
      label: 'Total Expenses',
      value: formatMoney(data.totalExpenses),
      bgRgb: [255, 241, 242],
      borderRgb: [254, 205, 211],
      valueRgb: [159, 18, 57],
    },
    {
      label: 'Net Profit / (Loss)',
      value: formatMoney(netProfit),
      bgRgb: netProfit >= 0 ? [240, 253, 250] : [255, 247, 237],
      borderRgb: netProfit >= 0 ? [153, 246, 228] : [254, 215, 170],
      valueRgb: netProfit >= 0 ? [17, 94, 89] : [154, 52, 18],
    },
  ])

  pdf.addSectionTitle('Operating Revenue', [16, 185, 129])
  pdf.addTable({
    head: [['Account Code', 'Account Name', 'Amount (USD)']],
    body: (data.revenueAccounts || []).map((acc) => [
      acc.accountCode || '-',
      acc.accountName || '',
      formatMoney(acc.balance),
    ]),
    foot: [['', 'Total Operating Revenue', formatMoney(data.totalRevenue)]],
    headFillRgb: [16, 185, 129],
    columnStyles: {
      0: { cellWidth: 90 },
      2: { halign: 'right', cellWidth: 110 },
    },
  })

  pdf.addSectionTitle('Operating Expenses', [225, 29, 72])
  pdf.addTable({
    head: [['Account Code', 'Account Name', 'Amount (USD)']],
    body: (data.expenseAccounts || []).map((acc) => [
      acc.accountCode || '-',
      acc.accountName || '',
      formatMoney(acc.balance),
    ]),
    foot: [['', 'Total Operating Expenses', formatMoney(data.totalExpenses)]],
    headFillRgb: [225, 29, 72],
    columnStyles: {
      0: { cellWidth: 90 },
      2: { halign: 'right', cellWidth: 110 },
    },
  })

  pdf.addHighlightBanner('NET PROFIT / (LOSS)', formatMoney(netProfit), {
    bgRgb: netProfit >= 0 ? [236, 253, 245] : [255, 241, 242],
    borderRgb: netProfit >= 0 ? [110, 231, 183] : [253, 164, 175],
    textRgb: netProfit >= 0 ? [6, 95, 70] : [159, 18, 57],
  })

  pdf.save(`profit-and-loss_${startDate}_to_${endDate}.pdf`)
}

export function exportBalanceSheetPdf(data, { asOfDate }) {
  if (!data) return
  const totalLE = (data.totalLiabilities || 0) + (data.totalEquity || 0)
  const isBalanced = Math.abs((data.totalAssets || 0) - totalLE) < 0.01

  const pdf = createReportPdf({
    title: 'Balance Sheet',
    subtitle: 'Statement of financial position',
    meta: [
      { label: 'As of Date', value: asOfDate },
      { label: 'Currency', value: 'USD' },
      { label: 'Status', value: isBalanced ? 'In Balance' : 'Imbalance Detected' },
    ],
    accentRgb: [37, 99, 235],
  })

  pdf.addSummaryCards([
    {
      label: 'Total Assets',
      value: formatMoney(data.totalAssets),
      bgRgb: [236, 253, 245],
      borderRgb: [167, 243, 208],
      valueRgb: [6, 95, 70],
    },
    {
      label: 'Total Liabilities',
      value: formatMoney(data.totalLiabilities),
      bgRgb: [255, 241, 242],
      borderRgb: [254, 205, 211],
      valueRgb: [159, 18, 57],
    },
    {
      label: 'Total Equity',
      value: formatMoney(data.totalEquity),
      bgRgb: [239, 246, 255],
      borderRgb: [191, 219, 254],
      valueRgb: [30, 64, 175],
    },
    {
      label: 'Liabilities + Equity',
      value: formatMoney(totalLE),
      bgRgb: [248, 250, 252],
      borderRgb: [203, 213, 225],
      valueRgb: [15, 23, 42],
    },
  ])

  const flattenNodes = (nodes, depth = 0, out = []) => {
    if (!nodes) return out
    nodes.forEach((node) => {
      const hasChildren = node.children && node.children.length > 0
      if (node.balance !== 0 || hasChildren) {
        const indent = '    '.repeat(depth)
        out.push({
          row: [node.accountCode || '-', `${indent}${node.accountName || ''}`, formatMoney(node.balance)],
          isParent: hasChildren,
        })
        if (hasChildren) {
          flattenNodes(node.children, depth + 1, out)
        }
      }
    })
    return out
  }

  const renderSectionTable = (sectionTitle, nodes, totalLabel, totalValue, colorRgb) => {
    const flattened = flattenNodes(nodes)
    pdf.addSectionTitle(sectionTitle, colorRgb)
    pdf.addTable({
      head: [['Account Code', 'Account Name', 'Balance (USD)']],
      body: flattened.map((item) => item.row),
      foot: [['', totalLabel, formatMoney(totalValue)]],
      headFillRgb: colorRgb,
      columnStyles: {
        0: { cellWidth: 90 },
        2: { halign: 'right', cellWidth: 110 },
      },
      didParseCell: (hookData) => {
        if (hookData.section === 'body' && flattened[hookData.row.index]?.isParent) {
          hookData.cell.styles.fontStyle = 'bold'
        }
      },
    })
  }

  renderSectionTable('Assets', data.assets, 'TOTAL ASSETS', data.totalAssets, [16, 185, 129])
  renderSectionTable('Liabilities', data.liabilities, 'TOTAL LIABILITIES', data.totalLiabilities, [225, 29, 72])
  renderSectionTable('Equity', data.equity, 'TOTAL EQUITY', data.totalEquity, [37, 99, 235])

  pdf.addHighlightBanner('TOTAL LIABILITIES & EQUITY', formatMoney(totalLE), {
    bgRgb: isBalanced ? [236, 253, 245] : [255, 251, 235],
    borderRgb: isBalanced ? [110, 231, 183] : [252, 211, 77],
    textRgb: isBalanced ? [6, 95, 70] : [146, 64, 14],
  })

  pdf.save(`balance-sheet_as_of_${asOfDate}.pdf`)
}

export function exportAgingPdf(data, { type }) {
  if (!data) return
  const isAR = type === 'AR'
  const totalAmount = data.totalAmount || 0

  const pdf = createReportPdf({
    title: isAR ? 'Accounts Receivable Aging Report' : 'Accounts Payable Aging Report',
    subtitle: isAR
      ? 'Outstanding customer invoices by overdue duration'
      : 'Outstanding vendor bills by overdue duration',
    meta: [
      { label: 'Report Type', value: isAR ? 'Accounts Receivable (AR)' : 'Accounts Payable (AP)' },
      { label: 'Currency', value: 'USD' },
    ],
    accentRgb: isAR ? [217, 119, 6] : [225, 29, 72],
  })

  const buckets = data.buckets || []
  const totalItems = buckets.reduce((sum, b) => sum + (b.items?.length || 0), 0)

  pdf.addSummaryCards([
    {
      label: 'Total Outstanding',
      value: formatMoney(totalAmount),
      bgRgb: isAR ? [255, 251, 235] : [255, 241, 242],
      borderRgb: isAR ? [253, 230, 138] : [254, 205, 211],
      valueRgb: isAR ? [146, 64, 14] : [159, 18, 57],
    },
    {
      label: 'Open Documents',
      value: String(totalItems),
      bgRgb: [248, 250, 252],
      borderRgb: [226, 232, 240],
      valueRgb: [15, 23, 42],
    },
    {
      label: 'Aging Buckets',
      value: String(buckets.length),
      bgRgb: [248, 250, 252],
      borderRgb: [226, 232, 240],
      valueRgb: [15, 23, 42],
    },
  ])

  pdf.addSectionTitle('Summary by Aging Bucket', isAR ? [217, 119, 6] : [225, 29, 72])
  pdf.addTable({
    head: [['Aging Bucket', 'Documents', 'Amount (USD)', '% of Total']],
    body: buckets.map((b) => {
      const amt = b.amount || 0
      const pct = totalAmount > 0 ? ((amt / totalAmount) * 100).toFixed(1) : '0.0'
      return [b.name || '', String(b.items?.length || 0), formatMoney(amt), `${pct}%`]
    }),
    foot: [['TOTAL OUTSTANDING', String(totalItems), formatMoney(totalAmount), '100.0%']],
    headFillRgb: isAR ? [217, 119, 6] : [225, 29, 72],
    columnStyles: {
      1: { halign: 'right', cellWidth: 80 },
      2: { halign: 'right', cellWidth: 110 },
      3: { halign: 'right', cellWidth: 80 },
    },
  })

  const items = buckets
    .flatMap((b) => (b.items || []).map((item) => ({ ...item, bucketName: b.name })))
    .sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate))

  pdf.addSectionTitle(
    isAR ? 'Detailed Outstanding Invoices' : 'Detailed Outstanding Bills',
    isAR ? [217, 119, 6] : [225, 29, 72]
  )
  pdf.addTable({
    head: [['Document #', isAR ? 'Customer' : 'Supplier', 'Due Date', 'Aging Bucket', 'Amount (USD)']],
    body:
      items.length > 0
        ? items.map((item) => [
            item.docNumber || '-',
            item.name || '',
            item.dueDate || 'N/A',
            item.bucketName || '',
            formatMoney(item.amount),
          ])
        : [['-', 'No outstanding items', '-', '-', formatMoney(0)]],
    headFillRgb: isAR ? [217, 119, 6] : [225, 29, 72],
    columnStyles: {
      0: { cellWidth: 85 },
      2: { cellWidth: 75 },
      3: { cellWidth: 95 },
      4: { halign: 'right', cellWidth: 95 },
    },
  })

  pdf.save(`${isAR ? 'ar' : 'ap'}-aging-report.pdf`)
}

export function exportExpenseAnalysisPdf(data, { year }) {
  if (!data) return
  const categories = [...(data.expenseByCategory || [])].sort((a, b) => (b.balance || 0) - (a.balance || 0))
  const total = data.totalExpenses || 0
  const topCategory = categories[0]?.accountName || 'N/A'
  const useLandscape = categories.length > 5 && (data.monthlyTrends?.length || 0) > 0

  const pdf = createReportPdf({
    title: 'Expense Analysis Report',
    subtitle: 'Annual breakdown and monthly trends of operating expenses',
    meta: [
      { label: 'Fiscal Year', value: String(year) },
      { label: 'Currency', value: 'USD' },
    ],
    accentRgb: [124, 58, 237],
    orientation: useLandscape ? 'landscape' : 'portrait',
  })

  pdf.addSummaryCards([
    {
      label: 'Total Annual Expenses',
      value: formatMoney(total),
      bgRgb: [245, 243, 255],
      borderRgb: [221, 214, 254],
      valueRgb: [91, 33, 182],
    },
    {
      label: 'Top Expense Category',
      value: topCategory,
      bgRgb: [248, 250, 252],
      borderRgb: [226, 232, 240],
      valueRgb: [15, 23, 42],
    },
    {
      label: 'Expense Categories',
      value: String(categories.length),
      bgRgb: [248, 250, 252],
      borderRgb: [226, 232, 240],
      valueRgb: [15, 23, 42],
    },
  ])

  pdf.addSectionTitle('Expense Breakdown by Category', [124, 58, 237])
  pdf.addTable({
    head: [['Category', 'Annual Expense (USD)', '% of Total']],
    body: categories.map((item) => {
      const amt = item.balance || 0
      const pct = total > 0 ? ((amt / total) * 100).toFixed(1) : '0.0'
      return [item.accountName || '', formatMoney(amt), `${pct}%`]
    }),
    foot: [['TOTAL EXPENSES', formatMoney(total), '100.0%']],
    headFillRgb: [124, 58, 237],
    columnStyles: {
      1: { halign: 'right', cellWidth: 120 },
      2: { halign: 'right', cellWidth: 85 },
    },
  })

  if (data.monthlyTrends && data.monthlyTrends.length > 0) {
    const catNames = categories.map((c) => c.accountName)
    const monthColStyles = {}
    catNames.forEach((_, idx) => {
      monthColStyles[idx + 1] = { halign: 'right' }
    })
    monthColStyles[catNames.length + 1] = { halign: 'right', fontStyle: 'bold' }

    pdf.addSectionTitle('Monthly Expense Trends', [124, 58, 237])
    pdf.addTable({
      head: [['Month', ...catNames, 'Monthly Total']],
      body: data.monthlyTrends.map((trend) => {
        let mTotal = 0
        const vals = catNames.map((cat) => {
          const val = trend[cat] || 0
          mTotal += val
          return formatMoney(val)
        })
        return [trend.month, ...vals, formatMoney(mTotal)]
      }),
      headFillRgb: [124, 58, 237],
      columnStyles: monthColStyles,
    })
  }

  pdf.save(`expense-analysis_${year}.pdf`)
}

export function exportForecastPdf(data, { period, horizon, periodLabel, unitLabel }) {
  if (!data?.raw) return
  const historicalData = data.raw.historicalData || []
  const activeForecasts = (data.raw.forecastData || []).slice(0, horizon)

  const avgHistRev =
    historicalData.reduce((sum, d) => sum + (d.revenue || 0), 0) / Math.max(1, historicalData.length)
  const avgForecastRev =
    activeForecasts.reduce((sum, d) => sum + (d.revenue || 0), 0) / Math.max(1, activeForecasts.length)
  const avgForecastExp =
    activeForecasts.reduce((sum, d) => sum + (d.expenses || 0), 0) / Math.max(1, activeForecasts.length)
  const projectedNet = avgForecastRev - avgForecastExp

  const pdf = createReportPdf({
    title: 'Financial Forecasting Report',
    subtitle: 'Historical performance and predictive revenue & expense projections',
    meta: [
      { label: 'Granularity', value: periodLabel },
      { label: 'Horizon', value: `${horizon} ${unitLabel}` },
      { label: 'Currency', value: 'USD' },
    ],
    accentRgb: [8, 145, 178],
  })

  pdf.addSummaryCards([
    {
      label: 'Avg Historical Revenue',
      value: formatMoney(avgHistRev),
      bgRgb: [248, 250, 252],
      borderRgb: [226, 232, 240],
      valueRgb: [15, 23, 42],
    },
    {
      label: 'Avg Forecast Revenue',
      value: formatMoney(avgForecastRev),
      bgRgb: [236, 254, 255],
      borderRgb: [165, 243, 252],
      valueRgb: [14, 116, 144],
    },
    {
      label: 'Avg Forecast Expenses',
      value: formatMoney(avgForecastExp),
      bgRgb: [255, 241, 242],
      borderRgb: [254, 205, 211],
      valueRgb: [159, 18, 57],
    },
    {
      label: 'Projected Net Margin',
      value: formatMoney(projectedNet),
      bgRgb: projectedNet >= 0 ? [236, 253, 245] : [255, 247, 237],
      borderRgb: projectedNet >= 0 ? [167, 243, 208] : [254, 215, 170],
      valueRgb: projectedNet >= 0 ? [6, 95, 70] : [154, 52, 18],
    },
  ])

  pdf.addSectionTitle('Historical Periods', [71, 85, 105])
  pdf.addTable({
    head: [['Period', 'Revenue (USD)', 'Expenses (USD)', 'Net Margin (USD)']],
    body: historicalData.map((d) => {
      const rev = d.revenue || 0
      const exp = d.expenses || 0
      return [d.month, formatMoney(rev), formatMoney(exp), formatMoney(rev - exp)]
    }),
    headFillRgb: [71, 85, 105],
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
    },
  })

  pdf.addSectionTitle(`Forecasted Periods (${horizon} ${unitLabel} Horizon — P10/P90 Bounds)`, [8, 145, 178])
  pdf.addTable({
    head: [['Period', 'Forecast Revenue', '90% Confidence Bound', 'Forecast Expenses', 'Projected Net']],
    body: activeForecasts.map((d) => {
      const rev = d.revenue || 0
      const exp = d.expenses || 0
      const low = d.lowerRevenueBound != null ? Number(d.lowerRevenueBound) : rev * 0.9
      const high = d.upperRevenueBound != null ? Number(d.upperRevenueBound) : rev * 1.1
      return [
        d.month,
        formatMoney(rev),
        `${formatMoney(low)} - ${formatMoney(high)}`,
        formatMoney(exp),
        formatMoney(rev - exp),
      ]
    }),
    headFillRgb: [8, 145, 178],
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'center' },
      3: { halign: 'right' },
      4: { halign: 'right' },
    },
  })

  pdf.save(`financial-forecast_${period}_${horizon}.pdf`)
}
