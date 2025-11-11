'use client'

import { Transaction } from '@finai/contracts'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts'

interface Props {
  transactions: Transaction[]
  limit?: number
}

export function TopMerchants({ transactions, limit = 10 }: Props) {
  // Group by merchant (expenses only)
  const byMerchant = transactions
    .filter(tx => tx.amount < 0 && tx.merchant)
    .reduce((acc, tx) => {
      const merchant = tx.merchant || 'Unknown'
      acc[merchant] = (acc[merchant] || 0) + Math.abs(tx.amount)
      return acc
    }, {} as Record<string, number>)
  
  const data = Object.entries(byMerchant)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, limit)
    .map(item => ({
      ...item,
      name: item.name.length > 20 ? item.name.substring(0, 20) + '...' : item.name,
    }))
  
  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-500">
        No merchant data available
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
        <Bar dataKey="value" fill="#3b82f6" radius={[0, 8, 8, 0]} />
      </BarChart>
    </ResponsiveContainer>
  )
}

