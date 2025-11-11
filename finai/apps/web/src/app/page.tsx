'use client'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getTransactions, getMonthlyInsights, getCustomInsights, getCategories } from '@/lib/api'
import { Transaction } from '@finai/contracts'
import { format, subMonths, startOfMonth, endOfMonth, startOfYear, subYears, parseISO, isValid } from 'date-fns'
import { IncomeVsExpense } from '@/components/charts/IncomeVsExpense'
import { CategoryDonut } from '@/components/charts/CategoryDonut'
import { CashflowLine } from '@/components/charts/CashflowLine'
import { TopMerchants } from '@/components/charts/TopMerchants'
import { MonthlyTrend } from '@/components/charts/MonthlyTrend'
import { CategoryTrend } from '@/components/charts/CategoryTrend'
import { SpendingPattern } from '@/components/charts/SpendingPattern'
import { ExpenseBreakdown } from '@/components/charts/ExpenseBreakdown'
import { InsightsCard } from '@/components/InsightsCard'
import { ProtectedRoute } from '@/components/layout/ProtectedRoute'
import Link from 'next/link'
import { ArrowUpTrayIcon, ArrowTrendingUpIcon, ArrowTrendingDownIcon, FunnelIcon } from '@heroicons/react/24/outline'
import React, { useState } from 'react'

type TimePeriod = 'this-month' | 'last-month' | 'last-3-months' | 'last-6-months' | 'this-year' | 'all-time'

function DashboardContent() {
  const [timePeriod, setTimePeriod] = useState<TimePeriod>('last-6-months')
  const [selectedCategory, setSelectedCategory] = useState<string>('')
  const queryClient = useQueryClient()
  
  // Get categories for filter
  const { data: categoriesData, isLoading: categoriesLoading } = useQuery({
    queryKey: ['categories'],
    queryFn: getCategories,
  })
  
  // Ensure categories is always an array
  const categories = Array.isArray(categoriesData) ? categoriesData : (categoriesLoading ? [] : [])
  
  // Calculate date range based on time period
  const getDateRange = (period: TimePeriod) => {
    const today = new Date()
    let startDate: Date
    let endDate: Date
    
    switch (period) {
      case 'this-month':
        startDate = startOfMonth(today)
        endDate = endOfMonth(today)
        break
      case 'last-month':
        startDate = startOfMonth(subMonths(today, 1))
        endDate = endOfMonth(subMonths(today, 1))
        break
      case 'last-3-months':
        startDate = startOfMonth(subMonths(today, 3))
        endDate = endOfMonth(today) // Include full current month
        break
      case 'last-6-months':
        startDate = startOfMonth(subMonths(today, 6))
        endDate = endOfMonth(today) // Include full current month
        break
      case 'this-year':
        startDate = startOfYear(today)
        endDate = endOfMonth(today) // Include full current month
        break
      case 'all-time':
        // For all-time, use a very wide date range to ensure we get everything
        // We'll skip date filters in the API call, but need dates for the query key
        startDate = new Date(2000, 0, 1) // January 1, 2000
        endDate = new Date(2100, 11, 31) // December 31, 2100
        break
      default:
        startDate = startOfMonth(subMonths(today, 6))
        endDate = endOfMonth(today)
    }
    
    return {
      from: format(startDate, 'yyyy-MM-dd'),
      to: format(endDate, 'yyyy-MM-dd'),
    }
  }
  
  // Calculate date range based on time period - memoize to prevent unnecessary recalculations
  const dateRange = React.useMemo(() => getDateRange(timePeriod), [timePeriod])
  const currentMonth = format(new Date(), 'yyyy-MM')
  
  // Calculate limit based on time period
  const getLimit = (period: TimePeriod) => {
    switch (period) {
      case 'this-month':
      case 'last-month':
        return 1000
      case 'last-3-months':
        return 2000
      case 'last-6-months':
        return 3000
      case 'this-year':
        return 5000
      case 'all-time':
        return 10000 // API max limit - should be enough for all 2,215 transactions
      default:
        return 3000
    }
  }
  
  // Track the previous filter to detect changes
  const prevFilterRef = React.useRef<string>('')
  
  // Get transactions with filters
  // Include timePeriod in query key to ensure proper cache invalidation
  const { data: transactionsData, isLoading, error, isFetching, isRefetching } = useQuery({
    queryKey: ['transactions', 'dashboard', timePeriod, dateRange.from, dateRange.to, selectedCategory || 'all'],
    queryFn: async () => {
      const currentFilter = `${timePeriod}-${selectedCategory || 'all'}-${dateRange.from}-${dateRange.to}`
      const limit = getLimit(timePeriod)
      const shouldUseDateFilter = timePeriod !== 'all-time'
      
      console.log('Dashboard: API CALL - Fetching transactions with filters:', {
        timePeriod,
        from: shouldUseDateFilter ? dateRange.from : 'none (all-time)',
        to: shouldUseDateFilter ? dateRange.to : 'none (all-time)',
        category: selectedCategory || undefined,
        limit: limit,
        currentFilter,
        timestamp: new Date().toISOString(),
      })
      
      // For all-time, don't pass date filters to get all transactions
      // Supabase has a 1000 row limit per request, so we need to fetch in batches
      let allTransactions: Transaction[] = []
      let totalFetched = 0
      const batchSize = 1000 // Supabase PostgREST max per request
      const maxLimit = limit
      
      while (totalFetched < maxLimit) {
        const batchLimit = Math.min(batchSize, maxLimit - totalFetched)
        const batchResult = await getTransactions({
          from: shouldUseDateFilter ? dateRange.from : undefined,
          to: shouldUseDateFilter ? dateRange.to : undefined,
          category: selectedCategory || undefined,
          limit: batchLimit,
          offset: totalFetched,
        })
        
        if (!batchResult.transactions || batchResult.transactions.length === 0) {
          break
        }
        
        allTransactions = [...allTransactions, ...batchResult.transactions]
        totalFetched += batchResult.transactions.length
        
        // If we got fewer than requested, we've reached the end
        if (batchResult.transactions.length < batchLimit) {
          break
        }
        
        // If total indicates we've got everything, stop
        if (batchResult.total && totalFetched >= batchResult.total) {
          break
        }
      }
      
      const result = {
        transactions: allTransactions,
        total: allTransactions.length,
      }
      
      console.log('Dashboard: API RESPONSE - Received transactions:', {
        count: result.transactions?.length || 0,
        total: result.total || 0,
        timePeriod,
        dateRange: shouldUseDateFilter ? dateRange : 'all-time (no date filter)',
        limit: limit,
        timestamp: new Date().toISOString(),
      })
      
      return result
    },
    refetchOnWindowFocus: false, // Disable to prevent unnecessary refetches
    staleTime: 0, // Always consider data stale to prevent showing cached data from different filters
    gcTime: 0, // Don't keep in cache - always fetch fresh
    // Ensure we don't show stale data while fetching
    placeholderData: undefined, // Don't use placeholder data from previous queries
    // Force refetch when query key changes (filter changes)
    refetchOnMount: true,
    refetchOnReconnect: false,
    // Ensure query runs when enabled
    enabled: true,
  })
  
  // Track filter changes and invalidate query when filter changes
  const currentFilter = React.useMemo(() => {
    return `${timePeriod}-${selectedCategory || 'all'}-${dateRange.from}-${dateRange.to}`
  }, [timePeriod, selectedCategory, dateRange.from, dateRange.to])
  
  React.useEffect(() => {
    if (prevFilterRef.current && prevFilterRef.current !== currentFilter) {
      console.log('Dashboard: Filter changed from', prevFilterRef.current, 'to', currentFilter)
      // Invalidate and refetch transactions when filter changes
      queryClient.invalidateQueries({ 
        queryKey: ['transactions', 'dashboard'],
        exact: false,
      })
    }
    prevFilterRef.current = currentFilter
  }, [currentFilter, queryClient])
  
  // Get insights based on current filters
  const { data: insights } = useQuery({
    queryKey: ['insights', 'custom', timePeriod, dateRange.from, dateRange.to, selectedCategory || 'all'],
    queryFn: () => {
      // For all-time, don't pass date filters
      const shouldUseDateFilter = timePeriod !== 'all-time'
      return getCustomInsights(
        shouldUseDateFilter ? dateRange.from : undefined,
        shouldUseDateFilter ? dateRange.to : undefined,
        selectedCategory || undefined
      )
    },
    enabled: !!transactionsData && transactionsData.transactions.length > 0,
    staleTime: 0, // Always fetch fresh insights when filters change
    gcTime: 0,
  })
  
  // Filter transactions client-side for additional processing
  // Use useMemo to ensure we only recalculate when transactionsData or filters change
  const txns = React.useMemo(() => {
    // If we don't have data yet and we're not loading, return empty
    if (!transactionsData && !isLoading) {
      console.log('Dashboard: No data available, returning empty array')
      return []
    }
    
    // If we have data, process it
    let filtered = transactionsData?.transactions || []
    
    console.log('Dashboard: Processing transactions - Starting with', filtered.length, 'transactions from API for filter:', {
      timePeriod,
      selectedCategory,
      dateRange,
      isFetching,
      isLoading,
      isRefetching,
      hasData: !!transactionsData,
    })
    
    // Ensure dates are properly formatted and filter invalid ones
    filtered = filtered.map(tx => {
      let dateStr = tx.txn_date
      if (!dateStr) return null
      
      // Handle different date formats
      try {
        if (typeof dateStr === 'string') {
          // If it's already in ISO format (YYYY-MM-DD), use it
          if (dateStr.match(/^\d{4}-\d{2}-\d{2}/)) {
            dateStr = dateStr.substring(0, 10)
          } else {
            // Try to parse and reformat
            const date = new Date(dateStr)
            if (!isNaN(date.getTime())) {
              dateStr = format(date, 'yyyy-MM-dd')
            } else {
              return null
            }
          }
        } else if (dateStr && typeof dateStr === 'object' && 'getTime' in dateStr) {
          dateStr = format(dateStr as Date, 'yyyy-MM-dd')
        }
      } catch (e) {
        return null
      }
      
      return {
        ...tx,
        txn_date: dateStr,
      }
    }).filter((tx): tx is Transaction => tx !== null && !!tx.txn_date) // Filter out null/invalid transactions
    
    // Additional client-side filtering to ensure dates are within range
    // (This is a safety net in case backend filtering isn't working properly)
    filtered = filtered.filter(tx => {
      try {
        const txDate = new Date(tx.txn_date).getTime()
        const fromDate = new Date(dateRange.from).getTime()
        const toDate = new Date(dateRange.to).getTime() + 86400000 // Add 1 day to include end date
        
        // Check date range
        if (txDate < fromDate || txDate > toDate) {
          return false
        }
        
        // Check category filter
        if (selectedCategory && tx.category !== selectedCategory) {
          return false
        }
        
        return true
      } catch (e) {
        console.error('Error filtering transaction:', e, tx)
        return false
      }
    })
    
    // Sort by date (newest first)
    filtered.sort((a, b) => {
      try {
        const dateA = new Date(a.txn_date).getTime()
        const dateB = new Date(b.txn_date).getTime()
        return dateB - dateA
      } catch (e) {
        return 0
      }
    })
    
    console.log('Dashboard: Final filtered transactions:', filtered.length, 'for period:', timePeriod, 'dateRange:', dateRange)
    console.log('Dashboard: Charts will render:', filtered.length > 0)
    
    return filtered
  }, [transactionsData, timePeriod, selectedCategory, dateRange.from, dateRange.to, isFetching, isLoading])
  
  // Calculate stats from filtered transactions
  // Memoize to prevent recalculation on every render
  // IMPORTANT: This must be called before any early returns to follow React hooks rules
  const stats = React.useMemo(() => {
    const income = txns.filter(t => t.amount > 0).reduce((sum, t) => sum + t.amount, 0)
    const expenses = Math.abs(txns.filter(t => t.amount < 0).reduce((sum, t) => sum + t.amount, 0))
    const savings = income - expenses
    const savingsRate = income > 0 ? ((savings / income) * 100) : 0
    
    // Additional analytics
    const incomeCount = txns.filter(t => t.amount > 0).length
    const expenseCount = txns.filter(t => t.amount < 0).length
    const avgIncome = incomeCount > 0 ? income / incomeCount : 0
    const avgExpense = expenseCount > 0 ? expenses / expenseCount : 0
    const largestIncome = Math.max(...txns.filter(t => t.amount > 0).map(t => t.amount), 0)
    const largestExpense = Math.max(...txns.filter(t => t.amount < 0).map(t => Math.abs(t.amount)), 0)
    
    // Category breakdown
    const categoryBreakdown = txns
      .filter(t => t.amount < 0)
      .reduce((acc, tx) => {
        const cat = tx.category || 'Uncategorized'
        acc[cat] = (acc[cat] || 0) + Math.abs(tx.amount)
        return acc
      }, {} as Record<string, number>)
    
    const topCategory = Object.entries(categoryBreakdown)
      .sort((a, b) => b[1] - a[1])[0]?.[0] || 'N/A'
    
    console.log('Dashboard: Calculated stats for', timePeriod, ':', {
      income,
      expenses,
      savings,
      savingsRate,
      transactionCount: txns.length,
      dateRange,
    })
    
    return { 
      income, 
      expenses, 
      savings, 
      savingsRate,
      incomeCount,
      expenseCount,
      avgIncome,
      avgExpense,
      largestIncome,
      largestExpense,
      topCategory,
    }
  }, [txns, timePeriod, dateRange])
  
  const { 
    income, 
    expenses, 
    savings, 
    savingsRate,
    incomeCount,
    expenseCount,
    avgIncome,
    avgExpense,
    largestIncome,
    largestExpense,
    topCategory,
  } = stats
  
  // Show loading state when initially loading or when fetching new filter data
  // Don't show loading if we have data and are just refetching (allow showing current data with loading indicator)
  if (isLoading || (isFetching && !transactionsData && !isRefetching)) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading transactions...</p>
        </div>
      </div>
    )
  }
  
  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <p className="text-red-600 text-lg mb-2">Error loading transactions</p>
          <p className="text-gray-600 text-sm">{(error as Error).message}</p>
        </div>
      </div>
    )
  }
  
  // Get period label
  const getPeriodLabel = (period: TimePeriod) => {
    switch (period) {
      case 'this-month': return 'This Month'
      case 'last-month': return 'Last Month'
      case 'last-3-months': return 'Last 3 Months'
      case 'last-6-months': return 'Last 6 Months'
      case 'this-year': return 'This Year'
      case 'all-time': return 'All Time'
      default: return 'Last 6 Months'
    }
  }
  
  return (
    <div className="space-y-6">
      {/* Filters */}
      <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
        <div className="flex flex-col md:flex-row gap-4 items-start md:items-center">
          <div className="flex items-center gap-2">
            <FunnelIcon className="w-5 h-5 text-gray-400" />
            <span className="text-sm font-semibold text-gray-700">Filters:</span>
          </div>
          
          <div className="flex-1 flex flex-wrap gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Time Period</label>
              <select
                value={timePeriod}
                onChange={(e) => {
                  const newPeriod = e.target.value as TimePeriod
                  console.log('Dashboard: Time period changed to:', newPeriod)
                  setTimePeriod(newPeriod)
                }}
                className="rounded-xl border-2 border-gray-200 px-4 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 outline-none transition bg-white font-medium"
              >
                <option value="this-month">This Month</option>
                <option value="last-month">Last Month</option>
                <option value="last-3-months">Last 3 Months</option>
                <option value="last-6-months">Last 6 Months</option>
                <option value="this-year">This Year</option>
                <option value="all-time">All Time</option>
              </select>
            </div>
            
                        <div>
                          <label className="block text-xs font-medium text-gray-600 mb-1">Category</label>
                          <select
                            value={selectedCategory}
                            onChange={(e) => {
                              const newCategory = e.target.value
                              console.log('Dashboard: Category changed to:', newCategory)
                              setSelectedCategory(newCategory)
                            }}
                            className="rounded-xl border-2 border-gray-200 px-4 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 outline-none transition bg-white font-medium min-w-[150px]"
                          >
                <option value="">All Categories</option>
                {categories.length > 0 && categories.map(cat => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>
          </div>
          
          <div className="text-sm text-gray-600">
            <span className="font-semibold">{txns.length}</span> transactions
          </div>
        </div>
      </div>
      
      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="bg-gradient-to-br from-green-500 to-emerald-600 rounded-2xl p-6 text-white shadow-lg">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-medium opacity-90">Total Income</h3>
            <ArrowTrendingUpIcon className="w-6 h-6 opacity-80" />
          </div>
          <p className="text-3xl font-bold">€{income.toLocaleString('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
          <p className="text-sm opacity-80 mt-2">{getPeriodLabel(timePeriod)} • {incomeCount} transactions</p>
        </div>
        
        <div className="bg-gradient-to-br from-red-500 to-rose-600 rounded-2xl p-6 text-white shadow-lg">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-medium opacity-90">Total Expenses</h3>
            <ArrowTrendingDownIcon className="w-6 h-6 opacity-80" />
          </div>
          <p className="text-3xl font-bold">€{expenses.toLocaleString('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
          <p className="text-sm opacity-80 mt-2">{getPeriodLabel(timePeriod)} • {expenseCount} transactions</p>
        </div>
        
        <div className="bg-gradient-to-br from-blue-500 to-indigo-600 rounded-2xl p-6 text-white shadow-lg">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-medium opacity-90">Savings</h3>
            <ArrowTrendingUpIcon className="w-6 h-6 opacity-80" />
          </div>
          <p className="text-3xl font-bold">€{savings.toLocaleString('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
          <p className="text-sm opacity-80 mt-2">{getPeriodLabel(timePeriod)}</p>
        </div>
        
        <div className="bg-gradient-to-br from-purple-500 to-pink-600 rounded-2xl p-6 text-white shadow-lg">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-medium opacity-90">Savings Rate</h3>
            <ArrowTrendingUpIcon className="w-6 h-6 opacity-80" />
          </div>
          <p className="text-3xl font-bold">{savingsRate.toFixed(1)}%</p>
          <p className="text-sm opacity-80 mt-2">{getPeriodLabel(timePeriod)}</p>
        </div>
      </div>
      
      {/* Additional Stats Cards */}
      {txns.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-medium text-gray-600">Avg Income</h3>
              <ArrowTrendingUpIcon className="w-5 h-5 text-gray-400" />
            </div>
            <p className="text-2xl font-bold text-gray-900">€{avgIncome.toLocaleString('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
            <p className="text-xs text-gray-500 mt-1">per transaction</p>
          </div>
          
          <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-medium text-gray-600">Avg Expense</h3>
              <ArrowTrendingDownIcon className="w-5 h-5 text-gray-400" />
            </div>
            <p className="text-2xl font-bold text-gray-900">€{avgExpense.toLocaleString('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
            <p className="text-xs text-gray-500 mt-1">per transaction</p>
          </div>
          
          <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-medium text-gray-600">Largest Expense</h3>
              <ArrowTrendingDownIcon className="w-5 h-5 text-red-500" />
            </div>
            <p className="text-2xl font-bold text-red-600">€{largestExpense.toLocaleString('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
            <p className="text-xs text-gray-500 mt-1">single transaction</p>
          </div>
          
          <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-medium text-gray-600">Top Category</h3>
              <ArrowTrendingUpIcon className="w-5 h-5 text-blue-500" />
            </div>
            <p className="text-2xl font-bold text-gray-900">{topCategory}</p>
            <p className="text-xs text-gray-500 mt-1">by spending</p>
          </div>
        </div>
      )}
      
      {/* Quick Action */}
      {txns.length === 0 && (
        <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 rounded-2xl p-8 text-center">
          <ArrowUpTrayIcon className="w-16 h-16 text-blue-600 mx-auto mb-4" />
          <h3 className="text-2xl font-bold text-gray-900 mb-2">Get Started</h3>
          <p className="text-gray-600 mb-6">Upload your first bank statement to see your financial overview</p>
          <Link
            href="/upload"
            className="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-xl hover:from-blue-700 hover:to-indigo-700 font-semibold shadow-lg transition-all transform hover:scale-105"
          >
            <ArrowUpTrayIcon className="w-5 h-5" />
            Upload Statement
          </Link>
        </div>
      )}
      
      {/* Charts Grid */}
      {txns.length > 0 ? (
        <>
          {/* Row 1: Main Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
              <h2 className="text-xl font-bold text-gray-900 mb-6">Income vs Expenses</h2>
              <IncomeVsExpense transactions={txns} />
            </div>
            
            <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
              <h2 className="text-xl font-bold text-gray-900 mb-6">Category Breakdown</h2>
              <CategoryDonut transactions={txns} />
            </div>
          </div>
          
          {/* Row 2: Trend Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
              <h2 className="text-xl font-bold text-gray-900 mb-6">Monthly Trend</h2>
              <MonthlyTrend transactions={txns} />
            </div>
            
            <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
              <h2 className="text-xl font-bold text-gray-900 mb-6">Cashflow Trend</h2>
              <CashflowLine transactions={txns} />
            </div>
          </div>
          
          {/* Row 3: Category & Merchants */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
              <h2 className="text-xl font-bold text-gray-900 mb-6">Category Trend</h2>
              <CategoryTrend transactions={txns} categories={categories} />
            </div>
            
            <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
              <h2 className="text-xl font-bold text-gray-900 mb-6">Top Merchants</h2>
              <TopMerchants transactions={txns} limit={10} />
            </div>
          </div>
          
          {/* Row 4: Spending Patterns & Expense Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
              <h2 className="text-xl font-bold text-gray-900 mb-6">Spending by Day of Week</h2>
              <SpendingPattern transactions={txns} />
            </div>
            
            <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
              <h2 className="text-xl font-bold text-gray-900 mb-6">Expense Breakdown</h2>
              <ExpenseBreakdown transactions={txns} />
            </div>
          </div>
          
          {/* Row 5: AI Insights */}
          <div className="grid grid-cols-1 gap-6">
            <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
              <InsightsCard insights={insights} />
            </div>
          </div>
        </>
      ) : (
        <div className="bg-white rounded-2xl shadow-lg p-8 border border-gray-100 text-center">
          <p className="text-gray-600">No transactions found. Upload statements to see analytics.</p>
        </div>
      )}
    </div>
  )
}

export default function DashboardPage() {
  return (
    <ProtectedRoute>
      <DashboardContent />
    </ProtectedRoute>
  )
}
