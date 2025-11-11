'use client'

import { useQuery } from '@tanstack/react-query'
import { getMonthlyInsights } from '@/lib/api'
import { format, subMonths } from 'date-fns'
import { useState } from 'react'
import { ProtectedRoute } from '@/components/layout/ProtectedRoute'

function InsightsContent() {
  const [selectedMonth, setSelectedMonth] = useState(format(new Date(), 'yyyy-MM'))
  
  const { data: insights, isLoading } = useQuery({
    queryKey: ['insights', selectedMonth],
    queryFn: () => getMonthlyInsights(selectedMonth),
  })
  
  // Generate last 12 months
  const months = Array.from({ length: 12 }, (_, i) => {
    const date = subMonths(new Date(), i)
    return {
      value: format(date, 'yyyy-MM'),
      label: format(date, 'MMMM yyyy'),
    }
  })
  
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-900 mb-2">AI Insights</h1>
        <p className="text-gray-600">Get personalized financial insights powered by AI</p>
      </div>
        
        <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
          <label className="block text-sm font-semibold text-gray-900 mb-3">
            Select Month
          </label>
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="w-full rounded-xl border-2 border-gray-200 px-4 py-3 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 outline-none transition"
          >
            {months.map(month => (
              <option key={month.value} value={month.value}>
                {month.label}
              </option>
            ))}
          </select>
        </div>
        
        {isLoading ? (
          <div className="text-center py-12">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
          </div>
        ) : insights ? (
          <div className="bg-white rounded-2xl shadow-lg p-8 border border-gray-100">
            <h2 className="text-2xl font-semibold mb-4">Monthly Summary</h2>
            <p className="text-gray-700 mb-6">{insights.summary}</p>
            
            <div className="mb-6">
              <h3 className="text-xl font-semibold mb-3">Highlights</h3>
              <ul className="space-y-2">
                {insights.highlights.map((highlight, i) => (
                  <li key={i} className="flex items-start">
                    <span className="text-green-500 mr-2">✓</span>
                    <span className="text-gray-700">{highlight}</span>
                  </li>
                ))}
              </ul>
            </div>
            
            <div>
              <h3 className="text-xl font-semibold mb-3">Savings Opportunities</h3>
              <ul className="space-y-2">
                {insights.savings_opportunities.map((opportunity, i) => (
                  <li key={i} className="flex items-start">
                    <span className="text-blue-500 mr-2">💡</span>
                    <span className="text-gray-700">{opportunity}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-2xl shadow-lg p-8 border border-gray-100 text-center">
            No insights available for this month. Upload statements to generate insights.
          </div>
        )}
    </div>
  )
}

export default function InsightsPage() {
  return (
    <ProtectedRoute>
      <InsightsContent />
    </ProtectedRoute>
  )
}

