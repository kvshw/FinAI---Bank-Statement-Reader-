'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { ProtectedRoute } from '@/components/layout/ProtectedRoute'
import { deleteAllUserData } from '@/lib/api'
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline'

function SettingsContent() {
  const [isDeleting, setIsDeleting] = useState(false)
  const [showConfirmDialog, setShowConfirmDialog] = useState(false)
  const router = useRouter()
  const queryClient = useQueryClient()
  
  const handleDeleteAllData = async () => {
    setShowConfirmDialog(true)
  }
  
  const confirmDelete = async () => {
    setIsDeleting(true)
    try {
      await deleteAllUserData()
      
      // Invalidate all queries
      queryClient.invalidateQueries()
      
      // Show success message
      alert('All your data has been deleted successfully.')
      
      // Redirect to dashboard
      router.push('/')
    } catch (error: any) {
      alert(`Failed to delete data: ${error.message || 'Unknown error'}`)
    } finally {
      setIsDeleting(false)
      setShowConfirmDialog(false)
    }
  }
  
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-900 mb-2">Settings</h1>
        <p className="text-gray-600">Manage your account and preferences</p>
      </div>
        
        <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
          <h2 className="text-xl font-semibold mb-4">Profile</h2>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-gray-900 mb-2">Full Name</label>
              <input
                type="text"
                className="w-full rounded-xl border-2 border-gray-200 px-4 py-3 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 outline-none transition"
                placeholder="Your name"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-900 mb-2">Currency</label>
              <select className="w-full rounded-xl border-2 border-gray-200 px-4 py-3 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 outline-none transition">
                <option value="EUR">EUR (€)</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-900 mb-2">Locale</label>
              <select className="w-full rounded-xl border-2 border-gray-200 px-4 py-3 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 outline-none transition">
                <option value="fi-FI">Finnish (fi-FI)</option>
              </select>
            </div>
            <button className="px-6 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-xl hover:from-blue-700 hover:to-indigo-700 font-semibold shadow-lg transition-all transform hover:scale-105">
              Save Changes
            </button>
          </div>
        </div>
        
        <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
          <h2 className="text-xl font-semibold mb-4">Data Privacy</h2>
          <p className="text-gray-700 mb-4">
            Your data is encrypted at rest and processed securely. We comply with GDPR regulations.
          </p>
          <button 
            onClick={handleDeleteAllData}
            disabled={isDeleting}
            className="px-6 py-3 bg-red-600 text-white rounded-xl hover:bg-red-700 font-semibold transition-all shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isDeleting ? 'Deleting...' : 'Delete All Data'}
          </button>
        </div>
        
        {/* Confirmation Dialog */}
        {showConfirmDialog && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4">
              <div className="flex items-start gap-4">
                <div className="flex-shrink-0">
                  <ExclamationTriangleIcon className="w-8 h-8 text-red-600" />
                </div>
                <div className="flex-1">
                  <h3 className="text-xl font-bold text-gray-900 mb-2">Delete All Data</h3>
                  <p className="text-gray-700 mb-4">
                    Are you sure you want to delete all your data? This action cannot be undone.
                  </p>
                  <p className="text-sm text-gray-600 mb-4">
                    This will permanently delete:
                  </p>
                  <ul className="text-sm text-gray-600 list-disc list-inside mb-4 space-y-1">
                    <li>All transactions</li>
                    <li>All bank statements</li>
                    <li>All uploaded files</li>
                  </ul>
                  <div className="flex gap-3">
                    <button
                      onClick={() => setShowConfirmDialog(false)}
                      disabled={isDeleting}
                      className="flex-1 px-4 py-2 bg-gray-200 text-gray-800 rounded-xl hover:bg-gray-300 font-semibold transition-colors disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={confirmDelete}
                      disabled={isDeleting}
                      className="flex-1 px-4 py-2 bg-red-600 text-white rounded-xl hover:bg-red-700 font-semibold transition-colors disabled:opacity-50"
                    >
                      {isDeleting ? 'Deleting...' : 'Delete All Data'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
    </div>
  )
}

export default function SettingsPage() {
  return (
    <ProtectedRoute>
      <SettingsContent />
    </ProtectedRoute>
  )
}

