'use client'

import { Transaction } from '@finai/contracts'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { format, parseISO, isValid } from 'date-fns'

interface Props {
  transactions: Transaction[]
  categories?: string[]
}

export function CategoryTrend({ transactions, categories }: Props) {
  // Group by month and category
  const byMonthCategory = transactions
    .filter(tx => tx.amount < 0) // Only expenses
    .reduce((acc, tx) => {
      try {
        let dateStr = tx.txn_date
        if (typeof dateStr === 'string') {
          if (dateStr.match(/^\d{4}-\d{2}-\d{2}/)) {
            dateStr = dateStr.substring(0, 10)
          }
        }
        const date = parseISO(dateStr)
        if (!isValid(date)) return acc
        
        const monthKey = format(date, 'yyyy-MM')
        const category = tx.category || 'Uncategorized'
        
        if (!acc[monthKey]) {
          acc[monthKey] = {}
        }
        
        acc[monthKey][category] = (acc[monthKey][category] || 0) + Math.abs(tx.amount)
        
        return acc
      } catch {
        return acc
      }
    }, {} as Record<string, Record<string, number>>)
  
  // Get top categories
  const allCategories = categories || Array.from(
    new Set(transactions.filter(tx => tx.amount < 0).map(tx => tx.category || 'Uncategorized'))
  )
  
  const categoryTotals = allCategories.reduce((acc, cat) => {
    const total = transactions
      .filter(tx => tx.amount < 0 && (tx.category || 'Uncategorized') === cat)
      .reduce((sum, tx) => sum + Math.abs(tx.amount), 0)
    acc[cat] = total
    return acc
  }, {} as Record<string, number>)
  
  const topCategories = Object.entries(categoryTotals)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([cat]) => cat)
  
  // Build data array
  const months = Object.keys(byMonthCategory).sort()
  const data = months.map(month => {
    const monthData: any = { month: format(parseISO(month + '-01'), 'MMM') }
    topCategories.forEach(cat => {
      monthData[cat] = byMonthCategory[month]?.[cat] || 0
    })
    return monthData
  })
  
  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-500">
        No category trend data available
      </div>
    )
  }
  
  const colors = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6']
  
  return (
    <ResponsiveContainer width="100%" height={300}>
      <BarChart data={data}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis dataKey="month" />
        <YAxis tickFormatter={(value) => `€${(value / 1000).toFixed(0)}k`} />
        <Tooltip formatter={(value: number) => `€${value.toLocaleString('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} />
        <Legend />
        {topCategories.map((cat, index) => (
          <Bar key={cat} dataKey={cat} stackId="a" fill={colors[index % colors.length]} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  )
}

