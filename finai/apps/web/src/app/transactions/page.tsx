'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { getTransactions, updateTransaction, deleteTransaction, createTransaction, getCategoriesWithSubcategories } from '@/lib/api'
import { Transaction } from '@finai/contracts'
import { useState } from 'react'
import React from 'react'
import { ProtectedRoute } from '@/components/layout/ProtectedRoute'
import { 
  MagnifyingGlassIcon, 
  PencilIcon, 
  TrashIcon, 
  PlusIcon,
  FunnelIcon,
  XMarkIcon,
  ChevronLeftIcon,
  ChevronRightIcon
} from '@heroicons/react/24/outline'
import { format, parseISO, isValid } from 'date-fns'

function TransactionsContent() {
  const [filters, setFilters] = useState({
    search: '',
    from: '',
    to: '',
    category: '',
    type: '', // 'income' | 'expense' | ''
    minAmount: '',
    maxAmount: '',
  })
  
  const [showFilters, setShowFilters] = useState(false)
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [currentPage, setCurrentPage] = useState(1)
  const transactionsPerPage = 100
  
  const queryClient = useQueryClient()
  
  // Get categories with subcategories
  const { data: categoriesData, isLoading: categoriesLoading } = useQuery({
    queryKey: ['categories'],
    queryFn: getCategoriesWithSubcategories,
  })
  
  // Ensure categories is always an array
  const categories = Array.isArray(categoriesData?.categories) 
    ? categoriesData.categories 
    : []
  const subcategories = categoriesData?.subcategories || {}
  
  // Debug: Log categories loading state
  React.useEffect(() => {
    if (categoriesLoading) {
      console.log('Categories are loading...')
    }
    if (categories.length === 0 && !categoriesLoading && categoriesData) {
      console.warn('No categories loaded. categoriesData:', categoriesData)
    }
  }, [categoriesLoading, categories.length, categoriesData])
  
  // Get transactions - fetch all with pagination support
  // Use batch fetching to get all transactions (Supabase has 1000 row limit per request)
  const { data, isLoading } = useQuery({
    queryKey: ['transactions', filters],
    queryFn: async () => {
      // Fetch all transactions in batches (Supabase PostgREST has 1000 row limit)
      let allTransactions: Transaction[] = []
      let totalFetched = 0
      const batchSize = 1000
      const maxLimit = 50000 // Max we'll fetch
      
      while (totalFetched < maxLimit) {
        const batchResult = await getTransactions({
          from: filters.from || undefined,
          to: filters.to || undefined,
          category: filters.category || undefined,
          limit: batchSize,
          offset: totalFetched,
        })
        
        if (!batchResult.transactions || batchResult.transactions.length === 0) {
          break
        }
        
        allTransactions = [...allTransactions, ...batchResult.transactions]
        totalFetched += batchResult.transactions.length
        
        // If we got fewer than requested, we've reached the end
        if (batchResult.transactions.length < batchSize) {
          break
        }
        
        // If total indicates we've got everything, stop
        if (batchResult.total && totalFetched >= batchResult.total) {
          break
        }
      }
      
      return {
        transactions: allTransactions,
        total: allTransactions.length,
      }
    },
  })
  
  // Filter transactions client-side for search, type, and amount
  const filteredTransactions = (data?.transactions || []).filter(tx => {
    // Search filter
    if (filters.search) {
      const searchLower = filters.search.toLowerCase()
      const matchesSearch = 
        tx.description.toLowerCase().includes(searchLower) ||
        (tx.merchant && tx.merchant.toLowerCase().includes(searchLower)) ||
        tx.category.toLowerCase().includes(searchLower)
      if (!matchesSearch) return false
    }
    
    // Type filter
    if (filters.type === 'income' && tx.amount <= 0) return false
    if (filters.type === 'expense' && tx.amount >= 0) return false
    
    // Amount filters
    if (filters.minAmount && Math.abs(tx.amount) < parseFloat(filters.minAmount)) return false
    if (filters.maxAmount && Math.abs(tx.amount) > parseFloat(filters.maxAmount)) return false
    
    return true
  })
  
  // Pagination calculations
  const totalPages = Math.ceil(filteredTransactions.length / transactionsPerPage)
  const startIndex = (currentPage - 1) * transactionsPerPage
  const endIndex = startIndex + transactionsPerPage
  const paginatedTransactions = filteredTransactions.slice(startIndex, endIndex)
  
  // Reset to page 1 when filters change
  React.useEffect(() => {
    setCurrentPage(1)
  }, [filters.search, filters.from, filters.to, filters.category, filters.type, filters.minAmount, filters.maxAmount])
  
  const updateMutation = useMutation({
    mutationFn: ({ id, updates }: { id: string; updates: any }) => {
      console.log('Updating transaction:', id, 'with updates:', updates)
      return updateTransaction(id, updates)
    },
    onSuccess: (data) => {
      console.log('Transaction updated successfully:', data)
      queryClient.invalidateQueries({ queryKey: ['transactions'] })
      queryClient.invalidateQueries({ queryKey: ['insights'] })
      setEditingTransaction(null)
    },
    onError: (error) => {
      console.error('Failed to update transaction:', error)
      alert(`Failed to update transaction: ${error instanceof Error ? error.message : 'Unknown error'}`)
    },
  })
  
  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteTransaction(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['transactions'] })
      queryClient.invalidateQueries({ queryKey: ['insights'] })
    },
  })
  
  const createMutation = useMutation({
    mutationFn: (transaction: any) => createTransaction(transaction),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['transactions'] })
      queryClient.invalidateQueries({ queryKey: ['insights'] })
      setShowCreateModal(false)
    },
  })
  
  const handleDelete = async (id: string) => {
    if (confirm('Are you sure you want to delete this transaction?')) {
      deleteMutation.mutate(id)
    }
  }
  
  const clearFilters = () => {
    setFilters({
      search: '',
      from: '',
      to: '',
      category: '',
      type: '',
      minAmount: '',
      maxAmount: '',
    })
  }
  
  const hasActiveFilters = filters.search || filters.from || filters.to || filters.category || filters.type || filters.minAmount || filters.maxAmount
  
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 mb-2">Transactions</h1>
          <p className="text-gray-600">Manage and track all your financial transactions</p>
        </div>
        <button
          onClick={() => setShowCreateModal(true)}
          className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-xl hover:from-blue-700 hover:to-indigo-700 font-semibold shadow-lg transition-all transform hover:scale-105"
        >
          <PlusIcon className="w-5 h-5" />
          Add Transaction
        </button>
      </div>
      
      {/* Search and Quick Filters */}
      <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
        <div className="flex gap-4 items-end">
          <div className="flex-1">
            <label className="block text-sm font-semibold text-gray-900 mb-2">
              Search Transactions
            </label>
            <div className="relative">
              <MagnifyingGlassIcon className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-400" />
              <input
                type="text"
                placeholder="Search by description, merchant, or category..."
                value={filters.search}
                onChange={(e) => setFilters({ ...filters, search: e.target.value })}
                className="w-full pl-10 pr-4 py-3 rounded-xl border-2 border-gray-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 outline-none transition"
              />
            </div>
          </div>
          <button
            onClick={() => setShowFilters(!showFilters)}
            className={`px-6 py-3 rounded-xl font-semibold transition-all flex items-center gap-2 ${
              showFilters || hasActiveFilters
                ? 'bg-blue-600 text-white hover:bg-blue-700'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            <FunnelIcon className="w-5 h-5" />
            Filters
            {hasActiveFilters && (
              <span className="ml-1 px-2 py-0.5 bg-white text-blue-600 rounded-full text-xs font-bold">
                {Object.values(filters).filter(v => v !== '').length}
              </span>
            )}
          </button>
        </div>
        
        {/* Advanced Filters */}
        {showFilters && (
          <div className="mt-6 pt-6 border-t border-gray-200">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">From Date</label>
                <input
                  type="date"
                  value={filters.from}
                  onChange={(e) => setFilters({ ...filters, from: e.target.value })}
                  className="w-full rounded-xl border-2 border-gray-200 px-4 py-2.5 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 outline-none transition"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">To Date</label>
                <input
                  type="date"
                  value={filters.to}
                  onChange={(e) => setFilters({ ...filters, to: e.target.value })}
                  className="w-full rounded-xl border-2 border-gray-200 px-4 py-2.5 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 outline-none transition"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">Category</label>
                <select
                  value={filters.category}
                  onChange={(e) => setFilters({ ...filters, category: e.target.value })}
                  className="w-full rounded-xl border-2 border-gray-200 px-4 py-2.5 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 outline-none transition"
                >
                  <option value="">All Categories</option>
                  {categories.map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">Type</label>
                <select
                  value={filters.type}
                  onChange={(e) => setFilters({ ...filters, type: e.target.value })}
                  className="w-full rounded-xl border-2 border-gray-200 px-4 py-2.5 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 outline-none transition"
                >
                  <option value="">All Types</option>
                  <option value="income">Income</option>
                  <option value="expense">Expenses</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">Min Amount (€)</label>
                <input
                  type="number"
                  step="0.01"
                  value={filters.minAmount}
                  onChange={(e) => setFilters({ ...filters, minAmount: e.target.value })}
                  placeholder="0.00"
                  className="w-full rounded-xl border-2 border-gray-200 px-4 py-2.5 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 outline-none transition"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">Max Amount (€)</label>
                <input
                  type="number"
                  step="0.01"
                  value={filters.maxAmount}
                  onChange={(e) => setFilters({ ...filters, maxAmount: e.target.value })}
                  placeholder="0.00"
                  className="w-full rounded-xl border-2 border-gray-200 px-4 py-2.5 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 outline-none transition"
                />
              </div>
            </div>
            {hasActiveFilters && (
              <div className="mt-4 flex justify-end">
                <button
                  onClick={clearFilters}
                  className="flex items-center gap-2 px-4 py-2 text-sm text-gray-600 hover:text-gray-900 transition-colors"
                >
                  <XMarkIcon className="w-4 h-4" />
                  Clear All Filters
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      
      {/* Transactions Table */}
      {isLoading ? (
        <div className="text-center py-12 bg-white rounded-2xl shadow-lg">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
          <p className="mt-4 text-gray-600">Loading transactions...</p>
        </div>
      ) : filteredTransactions.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-lg p-12 text-center">
          <p className="text-gray-600 text-lg">No transactions found</p>
          <p className="text-gray-500 text-sm mt-2">
            {hasActiveFilters ? 'Try adjusting your filters' : 'Upload a statement or add a transaction to get started'}
          </p>
        </div>
      ) : (
        <>
          {/* Results Count and Pagination Info */}
          <div className="bg-white rounded-2xl shadow-lg p-4 border border-gray-100 flex items-center justify-between">
            <div className="text-sm text-gray-600">
              Showing <span className="font-semibold text-gray-900">{startIndex + 1}</span> to{' '}
              <span className="font-semibold text-gray-900">{Math.min(endIndex, filteredTransactions.length)}</span> of{' '}
              <span className="font-semibold text-gray-900">{filteredTransactions.length}</span> transactions
            </div>
            {totalPages > 1 && (
              <div className="text-sm text-gray-600">
                Page <span className="font-semibold text-gray-900">{currentPage}</span> of{' '}
                <span className="font-semibold text-gray-900">{totalPages}</span>
              </div>
            )}
          </div>
          
          <div className="bg-white rounded-2xl shadow-lg overflow-hidden border border-gray-100">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gradient-to-r from-gray-50 to-gray-100">
                  <tr>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Date</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Description</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Merchant</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Category</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Bank</th>
                    <th className="px-6 py-4 text-right text-xs font-semibold text-gray-700 uppercase tracking-wider">Amount</th>
                    <th className="px-6 py-4 text-center text-xs font-semibold text-gray-700 uppercase tracking-wider">Actions</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {paginatedTransactions.map(tx => (
                    <TransactionRow
                      key={tx.id}
                      transaction={tx}
                      onEdit={() => setEditingTransaction(tx)}
                      onDelete={() => handleDelete(tx.id)}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          
          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="bg-white rounded-2xl shadow-lg p-4 border border-gray-100">
              <div className="flex items-center justify-between">
                <button
                  onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                  disabled={currentPage === 1}
                  className={`px-4 py-2 rounded-lg font-semibold transition-all flex items-center gap-2 ${
                    currentPage === 1
                      ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                      : 'bg-blue-600 text-white hover:bg-blue-700'
                  }`}
                >
                  <ChevronLeftIcon className="w-4 h-4" />
                  Previous
                </button>
                
                <div className="flex items-center gap-2">
                  {/* Show page numbers - smart pagination */}
                  {Array.from({ length: Math.min(7, totalPages) }, (_, i) => {
                    let pageNum: number
                    if (totalPages <= 7) {
                      pageNum = i + 1
                    } else if (currentPage <= 4) {
                      pageNum = i + 1
                    } else if (currentPage >= totalPages - 3) {
                      pageNum = totalPages - 6 + i
                    } else {
                      pageNum = currentPage - 3 + i
                    }
                    
                    return (
                      <button
                        key={pageNum}
                        onClick={() => setCurrentPage(pageNum)}
                        className={`px-4 py-2 rounded-lg font-semibold transition-all min-w-[40px] ${
                          currentPage === pageNum
                            ? 'bg-blue-600 text-white'
                            : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                        }`}
                      >
                        {pageNum}
                      </button>
                    )
                  })}
                </div>
                
                <button
                  onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                  disabled={currentPage === totalPages}
                  className={`px-4 py-2 rounded-lg font-semibold transition-all flex items-center gap-2 ${
                    currentPage === totalPages
                      ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                      : 'bg-blue-600 text-white hover:bg-blue-700'
                  }`}
                >
                  Next
                  <ChevronRightIcon className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
      
      {/* Edit Transaction Modal */}
      {editingTransaction && (
        <TransactionModal
          transaction={editingTransaction}
          categories={categories}
          subcategories={subcategories}
          onClose={() => setEditingTransaction(null)}
          onSave={(updates) => {
            updateMutation.mutate({ id: editingTransaction.id, updates })
          }}
          isLoading={updateMutation.isPending}
        />
      )}
      
      {/* Create Transaction Modal */}
      {showCreateModal && (
        <TransactionModal
          categories={categories}
          subcategories={subcategories}
          onClose={() => setShowCreateModal(false)}
          onSave={(transaction) => {
            createMutation.mutate(transaction)
          }}
          isLoading={createMutation.isPending}
        />
      )}
    </div>
  )
}

function TransactionRow({
  transaction,
  onEdit,
  onDelete,
}: {
  transaction: Transaction
  onEdit: () => void
  onDelete: () => void
}) {
  
  // Format date properly
  const formatDate = (dateStr: string) => {
    if (!dateStr) return 'N/A'
    try {
      // Try parsing as ISO date
      let date: Date
      if (dateStr.includes('-') && dateStr.length >= 10) {
        date = parseISO(dateStr.substring(0, 10))
      } else {
        date = new Date(dateStr)
      }
      if (isValid(date)) {
        return format(date, 'MMM dd, yyyy')
      }
    } catch (e) {
      // Fallback to original string
    }
    return dateStr
  }
  
  return (
    <tr className="hover:bg-gray-50 transition-colors">
      <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
        {formatDate(transaction.txn_date)}
      </td>
      <td className="px-6 py-4 text-sm text-gray-900 max-w-md">
        <div className="truncate" title={transaction.description}>
          {transaction.description}
        </div>
      </td>
      <td className="px-6 py-4 text-sm text-gray-600">
        {transaction.merchant || '-'}
      </td>
      <td className="px-6 py-4 whitespace-nowrap text-sm">
        <span className="px-3 py-1.5 bg-blue-50 text-blue-700 rounded-lg font-medium inline-block">
          {transaction.subcategory 
            ? `${transaction.category} → ${transaction.subcategory}`
            : transaction.category || 'Uncategorized'}
        </span>
      </td>
      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">
        {transaction.source_bank ? (
          <span className="px-2.5 py-1 bg-gray-100 text-gray-700 rounded-md font-medium text-xs">
            {transaction.source_bank}
          </span>
        ) : (
          <span className="text-gray-400">-</span>
        )}
      </td>
      <td className={`px-6 py-4 whitespace-nowrap text-sm font-bold text-right ${
        transaction.amount >= 0 ? 'text-green-600' : 'text-red-600'
      }`}>
        {transaction.amount >= 0 ? '+' : ''}€{Math.abs(transaction.amount).toLocaleString('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
      </td>
      <td className="px-6 py-4 whitespace-nowrap text-center">
        <div className="flex items-center justify-center gap-2">
          <button
            onClick={onEdit}
            className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
            title="Edit transaction"
          >
            <PencilIcon className="w-4 h-4" />
          </button>
          <button
            onClick={onDelete}
            className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
            title="Delete transaction"
          >
            <TrashIcon className="w-4 h-4" />
          </button>
        </div>
      </td>
    </tr>
  )
}

function TransactionModal({
  transaction,
  categories,
  subcategories,
  onClose,
  onSave,
  isLoading,
}: {
  transaction?: Transaction
  categories: string[]
  subcategories?: Record<string, string[]>
  onClose: () => void
  onSave: (updates: any) => void
  isLoading: boolean
}) {
  const isEdit = !!transaction
  
  // Format date for input field
  const formatDateForInput = (dateStr?: string) => {
    if (!dateStr) return format(new Date(), 'yyyy-MM-dd')
    try {
      let date: Date
      if (dateStr.includes('-') && dateStr.length >= 10) {
        date = parseISO(dateStr.substring(0, 10))
      } else {
        date = new Date(dateStr)
      }
      if (isValid(date)) {
        return format(date, 'yyyy-MM-dd')
      }
    } catch (e) {
      // Fallback
    }
    return format(new Date(), 'yyyy-MM-dd')
  }
  
  const [formData, setFormData] = useState({
    txn_date: formatDateForInput(transaction?.txn_date),
    description: transaction?.description || '',
    amount: transaction?.amount || 0,
    category: transaction?.category || 'Uncategorized',
    subcategory: transaction?.subcategory || '',
    merchant: transaction?.merchant || '',
    currency: transaction?.currency || 'EUR',
  })
  
  // Update formData when transaction prop changes (e.g., when editing a different transaction)
  React.useEffect(() => {
    if (transaction) {
      setFormData({
        txn_date: formatDateForInput(transaction.txn_date),
        description: transaction.description || '',
        amount: transaction.amount || 0,
        category: transaction.category || 'Uncategorized',
        subcategory: transaction.subcategory || '',
        merchant: transaction.merchant || '',
        currency: transaction.currency || 'EUR',
      })
    } else {
      // Reset form for new transaction
      setFormData({
        txn_date: formatDateForInput(undefined),
        description: '',
        amount: 0,
        category: 'Uncategorized',
        subcategory: '',
        merchant: '',
        currency: 'EUR',
      })
    }
  }, [transaction?.id, transaction?.category, transaction?.subcategory, transaction?.merchant])
  
  const availableSubcategories = subcategories?.[formData.category] || []
  
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    // Prepare data for saving - separate subcategory from merchant
    const saveData: any = {
      txn_date: formData.txn_date,
      description: formData.description,
      amount: formData.amount,
      category: formData.category,
      subcategory: formData.subcategory || null,
      merchant: formData.merchant || null,
      currency: formData.currency,
    }
    // Remove empty/null values (but keep null for optional fields)
    Object.keys(saveData).forEach(key => {
      if (saveData[key] === '' || (saveData[key] === null && (key === 'merchant' || key === 'subcategory'))) {
        // Keep null for merchant and subcategory (they're optional)
        if (key !== 'merchant' && key !== 'subcategory') {
          delete saveData[key]
        }
      }
    })
    console.log('Saving transaction data:', saveData)
    onSave(saveData)
  }
  
  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <div className="p-6 border-b border-gray-200">
          <div className="flex items-center justify-between">
            <h2 className="text-2xl font-bold text-gray-900">
              {isEdit ? 'Edit Transaction' : 'Add New Transaction'}
            </h2>
            <button
              onClick={onClose}
              className="text-gray-400 hover:text-gray-600 transition-colors"
            >
              <XMarkIcon className="w-6 h-6" />
            </button>
          </div>
        </div>
        
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-gray-900 mb-2">Date *</label>
              <input
                type="date"
                required
                value={formData.txn_date}
                onChange={(e) => setFormData({ ...formData, txn_date: e.target.value })}
                className="w-full rounded-xl border-2 border-gray-200 px-4 py-2.5 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 outline-none transition"
              />
            </div>
            
            <div>
              <label className="block text-sm font-semibold text-gray-900 mb-2">Amount (€) *</label>
              <input
                type="number"
                step="0.01"
                required
                value={formData.amount}
                onChange={(e) => setFormData({ ...formData, amount: parseFloat(e.target.value) || 0 })}
                className="w-full rounded-xl border-2 border-gray-200 px-4 py-2.5 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 outline-none transition"
              />
            </div>
            
            <div className="md:col-span-2">
              <label className="block text-sm font-semibold text-gray-900 mb-2">Description *</label>
              <input
                type="text"
                required
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Transaction description"
                className="w-full rounded-xl border-2 border-gray-200 px-4 py-2.5 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 outline-none transition"
              />
            </div>
            
            <div>
              <label className="block text-sm font-semibold text-gray-900 mb-2">Category</label>
              <select
                value={formData.category}
                onChange={(e) => {
                  const newCategory = e.target.value
                  setFormData({ 
                    ...formData, 
                    category: newCategory, 
                    subcategory: '' // Clear subcategory when category changes
                  })
                }}
                disabled={categories.length === 0}
                className="w-full rounded-xl border-2 border-gray-200 px-4 py-2.5 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 outline-none transition disabled:opacity-50 disabled:cursor-not-allowed bg-white"
              >
                {categories.length === 0 ? (
                  <option value="">Loading categories...</option>
                ) : (
                  <>
                    <option value="Uncategorized">Uncategorized</option>
                    {categories.filter(cat => cat !== 'Uncategorized').map(cat => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </>
                )}
              </select>
              {categories.length === 0 && (
                <p className="mt-1 text-xs text-gray-500">Please wait while categories load...</p>
              )}
            </div>
            
            {availableSubcategories.length > 0 && (
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">Subcategory</label>
                <select
                  value={formData.subcategory}
                  onChange={(e) => setFormData({ ...formData, subcategory: e.target.value })}
                  className="w-full rounded-xl border-2 border-gray-200 px-4 py-2.5 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 outline-none transition"
                >
                  <option value="">None</option>
                  {availableSubcategories.map(subcat => (
                    <option key={subcat} value={subcat}>{subcat}</option>
                  ))}
                </select>
              </div>
            )}
            
            <div>
              <label className="block text-sm font-semibold text-gray-900 mb-2">Merchant</label>
              <input
                type="text"
                value={formData.merchant}
                onChange={(e) => setFormData({ ...formData, merchant: e.target.value })}
                placeholder="Merchant name (e.g., store name, vendor)"
                className="w-full rounded-xl border-2 border-gray-200 px-4 py-2.5 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 outline-none transition"
              />
            </div>
          </div>
          
          <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-3 rounded-xl font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className="px-6 py-3 rounded-xl font-semibold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 disabled:opacity-50 transition-all"
            >
              {isLoading ? 'Saving...' : (isEdit ? 'Update Transaction' : 'Create Transaction')}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default function TransactionsPage() {
  return (
    <ProtectedRoute>
      <TransactionsContent />
    </ProtectedRoute>
  )
}
