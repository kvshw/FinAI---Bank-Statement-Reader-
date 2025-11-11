import { Transaction, Statement, Insight, ParseResponse } from '@finai/contracts'

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'

async function getAuthHeaders(): Promise<HeadersInit> {
  const { supabase } = await import('./supabase/client')
  const { data: { session } } = await supabase.auth.getSession()
  
  if (!session?.access_token) {
    throw new Error('Not authenticated')
  }
  
  return {
    'Authorization': `Bearer ${session.access_token}`,
    'Content-Type': 'application/json',
  }
}

export async function uploadStatement(file: File, sourceBank: string): Promise<{ statement_id: string; storage_path: string }> {
  const { supabase } = await import('./supabase/client')
  const { data: { session } } = await supabase.auth.getSession()
  
  if (!session?.access_token) {
    throw new Error('Not authenticated')
  }
  
  const formData = new FormData()
  formData.append('file', file)
  formData.append('source_bank', sourceBank)
  
  const response = await fetch(`${API_URL}/v1/upload`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${session.access_token}`,
    },
    body: formData,
  })
  
  if (!response.ok) {
    const error = await response.json()
    throw new Error(error.detail || 'Upload failed')
  }
  
  return response.json()
}

export async function parseStatement(storagePath: string, sourceBank: string, forceDuplicate: boolean = false): Promise<ParseResponse & { is_duplicate?: boolean; duplicate_info?: any; message?: string }> {
  const headers = await getAuthHeaders()
  
  const formData = new FormData()
  formData.append('storage_path', storagePath)
  formData.append('source_bank', sourceBank)
  formData.append('force_duplicate', forceDuplicate.toString())
  
  const response = await fetch(`${API_URL}/v1/parse`, {
    method: 'POST',
    headers: {
      'Authorization': (headers as Record<string, string>)['Authorization'],
    },
    body: formData,
  })
  
  if (!response.ok) {
    const error = await response.json()
    throw new Error(error.detail || 'Parse failed')
  }
  
  return response.json()
}

export async function uploadStatementsBatch(
  files: File[],
  sourceBank: string
): Promise<{
  uploaded: Array<{ statement_id: string; storage_path: string; filename: string }>
  errors: Array<{ filename: string; error: string }>
  total: number
  successful: number
  failed: number
}> {
  const { supabase } = await import('./supabase/client')
  const { data: { session } } = await supabase.auth.getSession()
  
  if (!session?.access_token) {
    throw new Error('Not authenticated')
  }
  
  const formData = new FormData()
  files.forEach(file => {
    formData.append('files', file)
  })
  formData.append('source_bank', sourceBank)
  
  const response = await fetch(`${API_URL}/v1/upload/batch`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${session.access_token}`,
    },
    body: formData,
  })
  
  if (!response.ok) {
    const error = await response.json()
    throw new Error(error.detail || 'Batch upload failed')
  }
  
  return response.json()
}

export async function parseStatementsBatch(
  storagePaths: string[],
  sourceBank: string
): Promise<{
  results: Array<{
    statement_id: string
    filename: string
    storage_path: string
    transactions_count: number
    status: string
  }>
  errors: Array<{ storage_path: string; filename?: string; error: string }>
  duplicates?: Array<{
    storage_path: string
    statement_id: string
    filename: string
    duplicate_info: any
    message: string
  }>
  total: number
  successful: number
  failed: number
}> {
  const headers = await getAuthHeaders()
  
  const response = await fetch(`${API_URL}/v1/parse/batch`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      storage_paths: storagePaths,
      source_bank: sourceBank,
    }),
  })
  
  if (!response.ok) {
    const error = await response.json()
    throw new Error(error.detail || 'Batch parse failed')
  }
  
  return response.json()
}

export async function getTransactions(params?: {
  from?: string
  to?: string
  category?: string
  limit?: number
  offset?: number
}): Promise<{ transactions: Transaction[]; total: number }> {
  const headers = await getAuthHeaders()
  
  const searchParams = new URLSearchParams()
  if (params?.from) searchParams.append('from', params.from)
  if (params?.to) searchParams.append('to', params.to)
  if (params?.category) searchParams.append('category', params.category)
  // Always include limit - backend default is 100, but we want more for dashboard
  if (params?.limit) {
    searchParams.append('limit', String(params.limit))
  } else {
    // Default to 10000 if not specified to get all transactions
    searchParams.append('limit', '10000')
  }
  if (params?.offset) searchParams.append('offset', String(params.offset))
  
  const response = await fetch(`${API_URL}/v1/transactions?${searchParams.toString()}`, {
    headers,
  })
  
  if (!response.ok) {
    throw new Error('Failed to fetch transactions')
  }
  
  return response.json()
}

export async function createTransaction(
  transaction: {
    txn_date: string
    description: string
    amount: number
    category?: string
    merchant?: string
    currency?: string
    balance_after?: number
  }
): Promise<Transaction> {
  const headers = await getAuthHeaders()
  
  const response = await fetch(`${API_URL}/v1/transactions`, {
    method: 'POST',
    headers,
    body: JSON.stringify(transaction),
  })
  
  if (!response.ok) {
    const error = await response.json()
    throw new Error(error.detail || 'Failed to create transaction')
  }
  
  return response.json()
}

export async function updateTransaction(
  id: string,
  updates: { 
    category?: string
    subcategory?: string | null
    merchant?: string
    description?: string
    amount?: number
    txn_date?: string
    balance_after?: number
    currency?: string
  }
): Promise<Transaction> {
  const headers = await getAuthHeaders()
  
  const response = await fetch(`${API_URL}/v1/transactions/${id}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(updates),
  })
  
  if (!response.ok) {
    const error = await response.json()
    throw new Error(error.detail || 'Failed to update transaction')
  }
  
  return response.json()
}

export async function deleteTransaction(id: string): Promise<void> {
  const headers = await getAuthHeaders()
  
  const response = await fetch(`${API_URL}/v1/transactions/${id}`, {
    method: 'DELETE',
    headers,
  })
  
  if (!response.ok) {
    const error = await response.json()
    throw new Error(error.detail || 'Failed to delete transaction')
  }
}

export async function deleteAllUserData(): Promise<{ success: boolean; message: string; deleted: any }> {
  const headers = await getAuthHeaders()
  
  const response = await fetch(`${API_URL}/v1/data/all`, {
    method: 'DELETE',
    headers,
  })
  
  if (!response.ok) {
    const error = await response.json()
    throw new Error(error.detail || 'Failed to delete all data')
  }
  
  return response.json()
}

export async function getCategories(): Promise<string[]> {
  try {
    const headers = await getAuthHeaders()
    
    const response = await fetch(`${API_URL}/v1/categories`, {
      headers,
    })
    
    if (!response.ok) {
      console.error('Failed to fetch categories:', response.status)
      return []
    }
    
    const data = await response.json()
    // Handle both response formats: { categories: [...] } or just the array
    if (Array.isArray(data)) {
      return data
    }
    if (data && Array.isArray(data.categories)) {
      return data.categories
    }
    
    console.warn('Unexpected categories response format:', data)
    return []
  } catch (error) {
    console.error('Error fetching categories:', error)
    return []
  }
}

export async function getCategoriesWithSubcategories(): Promise<{ categories: string[]; subcategories: Record<string, string[]> }> {
  const headers = await getAuthHeaders()
  
  const response = await fetch(`${API_URL}/v1/categories`, {
    headers,
  })
  
  if (!response.ok) {
    throw new Error('Failed to fetch categories')
  }
  
  return response.json()
}

export async function getMonthlyInsights(month: string): Promise<Insight> {
  const headers = await getAuthHeaders()
  
  const response = await fetch(`${API_URL}/v1/insights/monthly?month=${month}`, {
    headers,
  })
  
  if (!response.ok) {
    throw new Error('Failed to fetch insights')
  }
  
  return response.json()
}

export async function getCustomInsights(
  fromDate?: string,
  toDate?: string,
  category?: string
): Promise<Insight & { period?: string }> {
  const headers = await getAuthHeaders()
  
  const params = new URLSearchParams()
  if (fromDate) params.append('from_date', fromDate)
  if (toDate) params.append('to_date', toDate)
  if (category) params.append('category', category)
  
  const response = await fetch(`${API_URL}/v1/insights/custom?${params.toString()}`, {
    headers,
  })
  
  if (!response.ok) {
    throw new Error('Failed to fetch insights')
  }
  
  return response.json()
}

