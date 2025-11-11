'use client'

import { Transaction } from '@finai/contracts'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts'

interface Props {
  transactions: Transaction[]
}

const COLORS = ['#ef4444', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16', '#3b82f6', '#10b981']

export function ExpenseBreakdown({ transactions }: Props) {
  // Group expenses by category
  const byCategory = transactions
    .filter(tx => tx.amount < 0)
    .reduce((acc, tx) => {
      const cat = tx.category || 'Uncategorized'
      acc[cat] = (acc[cat] || 0) + Math.abs(tx.amount)
      return acc
    }, {} as Record<string, number>)
  
  const data = Object.entries(byCategory)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 8) // Top 8 categories
  
  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-500">
        No expense data available
      </div>
    )
  }
  
  return (
    <ResponsiveContainer width="100%" height={300}>
      <BarChart data={data} layout="vertical">
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis type="number" tickFormatter={(value) => `€${(value / 1000).toFixed(1)}k`} />
        <YAxis dataKey="name" type="category" width={120} />
        <Tooltip formatter={(value: number) => `€${value.toLocaleString('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} />
        <Bar dataKey="value" radius={[0, 8, 8, 0]}>
          {data.map((entry, index) => (
            <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}

