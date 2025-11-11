'use client'

import { Transaction } from '@finai/contracts'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts'
import { format, parseISO } from 'date-fns'

interface Props {
  transactions: Transaction[]
}

export function CashflowLine({ transactions }: Props) {
  // Group by date and calculate daily net cashflow
  const daily = transactions.reduce((acc, tx) => {
    // Ensure date is properly formatted
    let dateStr = tx.txn_date
    if (!dateStr) return acc
    
    // Handle date string format (might be YYYY-MM-DD or other formats)
    try {
      // If it's already in ISO format, use it
      if (dateStr.includes('-') && dateStr.length >= 10) {
        dateStr = dateStr.substring(0, 10) // Take YYYY-MM-DD part
      } else {
        // Try to parse and reformat
        const date = new Date(dateStr)
        if (isNaN(date.getTime())) return acc
        dateStr = format(date, 'yyyy-MM-dd')
      }
    } catch (e) {
      return acc
    }
    
    if (!acc[dateStr]) {
      acc[dateStr] = { date: dateStr, net: 0, income: 0, expenses: 0 }
    }
    if (tx.amount >= 0) {
      acc[dateStr].income += tx.amount
    } else {
      acc[dateStr].expenses += Math.abs(tx.amount)
    }
    acc[dateStr].net += tx.amount
    return acc
  }, {} as Record<string, { date: string; net: number; income: number; expenses: number }>)
  
  // Sort by date and calculate cumulative balance
  const sorted = Object.values(daily).sort((a, b) => a.date.localeCompare(b.date))
  
  let runningBalance = 0
  const data = sorted.map((item) => {
    runningBalance += item.net
    try {
      const dateObj = parseISO(item.date)
      return {
        ...item,
        dateFormatted: format(dateObj, 'MMM dd'),
        cumulative: runningBalance,
      }
    } catch (e) {
      return {
        ...item,
        dateFormatted: item.date,
        cumulative: runningBalance,
      }
    }
  })
  
  // Format tooltip values
  const formatCurrency = (value: number) => `€${value.toLocaleString('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  
  return (
    <ResponsiveContainer width="100%" height={300}>
      <LineChart data={data} margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
        <XAxis 
          dataKey="dateFormatted" 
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
          formatter={(value: number, name: string) => {
            if (name === 'cumulative') {
              return [formatCurrency(value), 'Cumulative Balance']
            }
            return [formatCurrency(value), name]
          }}
          labelFormatter={(label) => `Date: ${label}`}
          contentStyle={{ 
            backgroundColor: 'rgba(255, 255, 255, 0.95)',
            border: '1px solid #e5e7eb',
            borderRadius: '8px',
          }}
        />
        <Legend />
        <Line 
          type="monotone" 
          dataKey="cumulative" 
          stroke="#3b82f6" 
          strokeWidth={2}
          dot={false}
          name="Cumulative Balance"
          isAnimationActive={true}
        />
      </LineChart>
    </ResponsiveContainer>
  )
}

