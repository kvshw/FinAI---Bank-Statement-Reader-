'use client'

import { Transaction } from '@finai/contracts'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts'
import { format, parseISO, isValid } from 'date-fns'

interface Props {
  transactions: Transaction[]
}

export function IncomeVsExpense({ transactions }: Props) {
  // Group by month with proper date handling
  const monthly = transactions.reduce((acc, tx) => {
    if (!tx.txn_date) return acc
    
    // Extract month from date
    let monthStr = ''
    try {
      let date: Date
      if (tx.txn_date.includes('-') && tx.txn_date.length >= 10) {
        date = parseISO(tx.txn_date.substring(0, 10))
      } else {
        date = new Date(tx.txn_date)
      }
      if (isValid(date)) {
        monthStr = format(date, 'yyyy-MM')
      } else {
        return acc
      }
    } catch (e) {
      return acc
    }
    
    if (!acc[monthStr]) {
      acc[monthStr] = { month: monthStr, income: 0, expenses: 0 }
    }
    if (tx.amount > 0) {
      acc[monthStr].income += tx.amount
    } else {
      acc[monthStr].expenses += Math.abs(tx.amount)
    }
    return acc
  }, {} as Record<string, { month: string; income: number; expenses: number }>)
  
  // Format month labels for display
  const data = Object.values(monthly)
    .sort((a, b) => a.month.localeCompare(b.month))
    .map(item => ({
      ...item,
      monthLabel: format(parseISO(`${item.month}-01`), 'MMM yyyy'),
    }))
  
  return (
    <ResponsiveContainer width="100%" height={300}>
      <BarChart data={data} margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
        <XAxis 
          dataKey="monthLabel" 
          tick={{ fontSize: 12 }}
          angle={-45}
          textAnchor="end"
          height={60}
        />
        <YAxis 
          tickFormatter={(value) => `€${(value / 1000).toFixed(0)}k`}
          tick={{ fontSize: 12 }}
        />
        <Tooltip 
          formatter={(value: number) => `€${value.toLocaleString('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          contentStyle={{ 
            backgroundColor: 'rgba(255, 255, 255, 0.95)',
            border: '1px solid #e5e7eb',
            borderRadius: '8px',
          }}
        />
        <Legend />
        <Bar dataKey="income" fill="#10b981" name="Income" radius={[8, 8, 0, 0]} />
        <Bar dataKey="expenses" fill="#ef4444" name="Expenses" radius={[8, 8, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  )
}

