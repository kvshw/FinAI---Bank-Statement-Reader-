'use client'

import { useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { supabase } from '@/lib/supabase/client'

/**
 * Client-side callback page for handling OAuth callbacks
 * With detectSessionInUrl: true, Supabase automatically detects and exchanges the code
 */
export default function AuthCallbackPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // Check for error in URL first
    const errorParam = searchParams.get('error')
    const errorDescription = searchParams.get('error_description')
    
    if (errorParam || errorDescription) {
      const errorMsg = errorDescription || errorParam || 'Authentication failed'
      setError(errorMsg)
      setTimeout(() => {
        router.push(`/auth?error=${encodeURIComponent(errorMsg)}`)
      }, 2000)
      return
    }

    const code = searchParams.get('code')
    
    if (!code) {
      setError('No authentication code found. Please try signing in again.')
      setTimeout(() => {
        router.push('/auth?error=missing_code')
      }, 2000)
      setLoading(false)
      return
    }

    // Listen for auth state changes - Supabase will automatically exchange the code
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      console.log('Auth state changed:', event, session ? 'session exists' : 'no session')
      
      if (event === 'SIGNED_IN' && session) {
        // Success - redirect to home
        router.push('/')
        router.refresh()
        setLoading(false)
      } else if (event === 'SIGNED_OUT') {
        setError('Session was not created. Please try signing in again.')
        setTimeout(() => {
          router.push('/auth?error=session_failed')
        }, 2000)
        setLoading(false)
      } else if (event === 'TOKEN_REFRESHED' && session) {
        // Also handle token refresh as success
        router.push('/')
        router.refresh()
        setLoading(false)
      }
    })

    // Also try to get session after a delay in case automatic detection worked
    setTimeout(async () => {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession()
      
      if (sessionError && !sessionError.message.includes('No session')) {
        console.error('Session error:', sessionError)
        setError(sessionError.message)
        setTimeout(() => {
          router.push(`/auth?error=${encodeURIComponent(sessionError.message)}`)
        }, 3000)
        setLoading(false)
        return
      }

      if (session) {
        router.push('/')
        router.refresh()
        setLoading(false)
        return
      }

      // If no session after 2 seconds, try manual exchange
      console.log('No session detected, attempting manual exchange...')
      const { data, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code)
      
      if (exchangeError) {
        console.error('Manual exchange error:', exchangeError)
        
        // Debug info
        if (typeof window !== 'undefined') {
          const keys = Object.keys(localStorage)
          const supabaseKeys = keys.filter(k => k.includes('supabase') || k.includes('sb-'))
          console.log('Supabase-related localStorage keys:', supabaseKeys)
        }
        
        setError(exchangeError.message || 'Failed to exchange code. Please clear your browser cache and try again.')
        setTimeout(() => {
          router.push(`/auth?error=${encodeURIComponent(exchangeError.message || 'exchange_failed')}`)
        }, 3000)
        setLoading(false)
        return
      }

      if (data?.session) {
        router.push('/')
        router.refresh()
      } else {
        setError('No session created after exchange')
        setTimeout(() => {
          router.push('/auth?error=no_session')
        }, 3000)
      }
      setLoading(false)
    }, 2000)

    // Cleanup subscription on unmount
    return () => {
      subscription.unsubscribe()
    }
  }, [router, searchParams])

  if (error) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-blue-900 to-slate-900 flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          <div className="bg-red-500/20 backdrop-blur-xl border border-red-500/50 rounded-2xl p-8 shadow-2xl">
            <h2 className="text-2xl font-bold text-white mb-4">Authentication Error</h2>
            <p className="text-red-200 mb-6">{error}</p>
            <p className="text-sm text-slate-300 mb-4">Redirecting to sign in page...</p>
            <button
              onClick={() => router.push('/auth')}
              className="w-full py-3 px-4 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-xl font-semibold hover:from-blue-700 hover:to-indigo-700 transition-all"
            >
              Go to Sign In
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-blue-900 to-slate-900 flex items-center justify-center p-6">
      <div className="text-center">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 mb-6 shadow-lg">
          <svg className="animate-spin h-8 w-8 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
          </svg>
        </div>
        <h2 className="text-2xl font-bold text-white mb-2">Completing Sign In</h2>
        <p className="text-slate-300">Please wait while we verify your credentials...</p>
      </div>
    </div>
  )
}

