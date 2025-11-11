'use client'

import { Transaction } from '@finai/contracts'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { format, parseISO, isValid, getDay } from 'date-fns'

interface Props {
  transactions: Transaction[]
}

export function SpendingPattern({ transactions }: Props) {
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  
  // Group by day of week (expenses only)
  const byDay = transactions
    .filter(tx => tx.amount < 0)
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
        
        const dayOfWeek = getDay(date)
        const dayName = dayNames[dayOfWeek]
        
        acc[dayName] = (acc[dayName] || 0) + Math.abs(tx.amount)
        acc[dayName + '_count'] = (acc[dayName + '_count'] || 0) + 1
        
        return acc
      } catch {
        return acc
      }
    }, {} as Record<string, number>)
  
  const data = dayNames.map(day => ({
    day,
    amount: byDay[day] || 0,
    count: byDay[day + '_count'] || 0,
    avg: byDay[day] && byDay[day + '_count'] ? byDay[day] / byDay[day + '_count'] : 0,
  }))
  
  if (data.every(d => d.amount === 0)) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-500">
        No spending pattern data available
      </div>
    )
  }
  
  return (
    <ResponsiveContainer width="100%" height={300}>
      <BarChart data={data}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis dataKey="day" />
        <YAxis tickFormatter={(value) => `€${(value / 1000).toFixed(1)}k`} />
        <Tooltip 
          formatter={(value: number, name: string) => {
            if (name === 'amount') {
              return `€${value.toLocaleString('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
            }
            return value
          }}
          labelFormatter={(label) => `Day: ${label}`}
        />
        <Bar dataKey="amount" fill="#8b5cf6" radius={[8, 8, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  )
}

