'use client'

import { Transaction } from '@finai/contracts'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { format, parseISO, isValid } from 'date-fns'

interface Props {
  transactions: Transaction[]
}

export function MonthlyTrend({ transactions }: Props) {
  // Group by month
  const byMonth = transactions.reduce((acc, tx) => {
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
      const monthLabel = format(date, 'MMM yyyy')
      
      if (!acc[monthKey]) {
        acc[monthKey] = { month: monthLabel, income: 0, expenses: 0, net: 0 }
      }
      
      if (tx.amount > 0) {
        acc[monthKey].income += tx.amount
      } else {
        acc[monthKey].expenses += Math.abs(tx.amount)
      }
      acc[monthKey].net = acc[monthKey].income - acc[monthKey].expenses
      
      return acc
    } catch {
      return acc
    }
  }, {} as Record<string, { month: string; income: number; expenses: number; net: number }>)
  
  const data = Object.values(byMonth)
    .sort((a, b) => a.month.localeCompare(b.month))
    .slice(-12) // Last 12 months
  
  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-500">
        No monthly data available
      </div>
    )
  }
  
  return (
    <ResponsiveContainer width="100%" height={300}>
      <LineChart data={data}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis dataKey="month" angle={-45} textAnchor="end" height={80} />
        <YAxis tickFormatter={(value) => `€${(value / 1000).toFixed(0)}k`} />
        <Tooltip 
          formatter={(value: number) => `€${value.toLocaleString('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          labelStyle={{ color: '#374151' }}
        />
        <Legend />
        <Line type="monotone" dataKey="income" stroke="#10b981" strokeWidth={2} name="Income" dot={{ r: 4 }} />
        <Line type="monotone" dataKey="expenses" stroke="#ef4444" strokeWidth={2} name="Expenses" dot={{ r: 4 }} />
        <Line type="monotone" dataKey="net" stroke="#3b82f6" strokeWidth={2} name="Net" strokeDasharray="5 5" dot={{ r: 4 }} />
      </LineChart>
    </ResponsiveContainer>
  )
}

