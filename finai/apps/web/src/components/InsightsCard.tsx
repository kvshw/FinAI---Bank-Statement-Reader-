'use client'

import { Insight } from '@finai/contracts'
import { LightBulbIcon, SparklesIcon } from '@heroicons/react/24/outline'

interface Props {
  insights?: Insight & { period?: string; month?: string }
}

export function InsightsCard({ insights }: Props) {
  if (!insights) {
    return (
      <div>
        <div className="flex items-center gap-2 mb-4">
          <SparklesIcon className="w-6 h-6 text-blue-600" />
          <h2 className="text-xl font-bold text-gray-900">AI Insights</h2>
        </div>
        <div className="animate-pulse space-y-2">
          <div className="h-4 bg-gray-200 rounded w-3/4"></div>
          <div className="h-4 bg-gray-200 rounded w-1/2"></div>
        </div>
      </div>
    )
  }
  
  return (
    <div>
      <div className="flex items-center gap-2 mb-6">
        <SparklesIcon className="w-6 h-6 text-blue-600" />
        <h2 className="text-xl font-bold text-gray-900">AI Insights</h2>
        {(insights.period || insights.month) && (
          <span className="text-sm text-gray-500">({insights.period || insights.month})</span>
        )}
      </div>
      
      <div className="mb-6 p-4 bg-gradient-to-r from-blue-50 to-indigo-50 rounded-xl border border-blue-200">
        <p className="text-gray-800 leading-relaxed">{insights.summary}</p>
      </div>
      
      <div className="mb-6">
        <h3 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
          <span className="w-2 h-2 bg-green-500 rounded-full"></span>
          Highlights
        </h3>
        <ul className="space-y-2">
          {insights.highlights.map((h, i) => (
            <li key={i} className="flex items-start gap-2 text-sm text-gray-700">
              <span className="text-green-500 mt-1">•</span>
              <span>{h}</span>
            </li>
          ))}
        </ul>
      </div>
      
      <div>
        <h3 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
          <LightBulbIcon className="w-4 h-4 text-blue-600" />
          Savings Opportunities
        </h3>
        <ul className="space-y-2">
          {insights.savings_opportunities.map((s, i) => (
            <li key={i} className="flex items-start gap-2 text-sm text-blue-700">
              <span className="text-blue-500 mt-1">💡</span>
              <span>{s}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

