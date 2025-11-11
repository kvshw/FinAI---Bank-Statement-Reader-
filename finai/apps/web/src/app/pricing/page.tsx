'use client'

import { ProtectedRoute } from '@/components/layout/ProtectedRoute'

function PricingContent() {
  const plans = [
    {
      name: 'Free',
      price: '€0',
      features: [
        '2 uploads per month',
        'Basic dashboard',
        'Transaction viewing',
        'Manual categorization',
      ],
    },
    {
      name: 'Pro',
      price: '€9.99',
      features: [
        'Unlimited uploads',
        'AI insights',
        'PDF export',
        'Advanced analytics',
        'Email support',
      ],
    },
    {
      name: 'Premium',
      price: '€19.99',
      features: [
        'Everything in Pro',
        'Goal tracking',
        'AI financial coach',
        'Priority support',
        'Custom categories',
      ],
    },
  ]
  
  return (
    <div className="space-y-6">
      <div className="text-center">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">Choose Your Plan</h1>
        <p className="text-gray-600">Select the perfect plan for your financial needs</p>
      </div>
        
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {plans.map(plan => (
            <div key={plan.name} className={`bg-white rounded-2xl shadow-lg p-8 border-2 transition-all hover:scale-105 ${
              plan.name === 'Pro' ? 'border-blue-500 ring-2 ring-blue-200' : 'border-gray-200'
            }`}>
              <h2 className="text-2xl font-bold mb-2">{plan.name}</h2>
              <p className="text-3xl font-bold mb-4">{plan.price}<span className="text-lg text-gray-500">/mo</span></p>
              <ul className="space-y-2 mb-6">
                {plan.features.map((feature, i) => (
                  <li key={i} className="flex items-start">
                    <span className="text-green-500 mr-2">✓</span>
                    <span className="text-gray-700">{feature}</span>
                  </li>
                ))}
              </ul>
              <button className={`w-full px-6 py-3 rounded-xl font-semibold transition-all ${
                plan.name === 'Pro'
                  ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white hover:from-blue-700 hover:to-indigo-700 shadow-lg'
                  : 'bg-gray-100 text-gray-900 hover:bg-gray-200'
              }`}>
                {plan.name === 'Free' ? 'Get Started' : 'Subscribe'}
              </button>
            </div>
          ))}
        </div>
    </div>
  )
}

export default function PricingPage() {
  return (
    <ProtectedRoute>
      <PricingContent />
    </ProtectedRoute>
  )
}

