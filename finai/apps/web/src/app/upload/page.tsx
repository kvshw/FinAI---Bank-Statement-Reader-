'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useDropzone } from 'react-dropzone'
import { useQueryClient } from '@tanstack/react-query'
import { uploadStatementsBatch, parseStatementsBatch, parseStatement } from '@/lib/api'
import { ProtectedRoute } from '@/components/layout/ProtectedRoute'
import { ArrowUpTrayIcon, CheckCircleIcon, XMarkIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline'

type Bank = 'S-Pankki' | 'Nordea' | 'OP' | 'Danske Bank' | 'Other'

function UploadContent() {
  const [files, setFiles] = useState<File[]>([])
  const [bank, setBank] = useState<Bank>('S-Pankki')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [progress, setProgress] = useState<{ current: number; total: number; stage: string } | null>(null)
  const [results, setResults] = useState<{ successful: number; failed: number; errors: Array<{ filename: string; error: string }> } | null>(null)
  const [duplicateInfo, setDuplicateInfo] = useState<{ storagePath: string; statementId: string; duplicateInfo: any; message: string } | null>(null)
  const [pendingDuplicates, setPendingDuplicates] = useState<Array<{ storagePath: string; statementId: string; filename: string; duplicateInfo: any; message: string }>>([])
  const [batchResults, setBatchResults] = useState<{ successful: number; failed: number; errors: Array<{ filename: string; error: string }> } | null>(null)
  const router = useRouter()
  const queryClient = useQueryClient()
  
  const onDrop = (acceptedFiles: File[]) => {
    const newFiles = [...files, ...acceptedFiles]
    if (newFiles.length > 50) {
      setError(`Maximum 50 files allowed. You selected ${newFiles.length} files.`)
      return
    }
    setFiles(newFiles)
    setError(null)
    setSuccess(false)
    setResults(null)
  }
  
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'application/pdf': ['.pdf'],
      'text/csv': ['.csv'],
    },
    multiple: true,
    maxFiles: 50,
  })
  
  const removeFile = (index: number) => {
    setFiles(files.filter((_, i) => i !== index))
  }
  
  const handleUpload = async () => {
    if (files.length === 0) return
    
    const fileCount = files.length
    setLoading(true)
    setError(null)
    setSuccess(false)
    setDuplicateInfo(null)
    setProgress({ current: 0, total: fileCount, stage: 'Uploading files...' })
    
    try {
      // Upload all files
      const uploadResult = await uploadStatementsBatch(files, bank)
      
      if (uploadResult.errors.length > 0) {
        console.warn('Some files failed to upload:', uploadResult.errors)
      }
      
      if (uploadResult.uploaded.length === 0) {
        throw new Error('No files were uploaded successfully')
      }
      
      const uploadedCount = uploadResult.uploaded.length
      
      // Debug logging
      console.log('Upload result:', { uploadedCount, fileCount, uploaded: uploadResult.uploaded.length, errors: uploadResult.errors.length })
      
      // For single file uploads, check for duplicates and show confirmation
      if (uploadedCount === 1 && fileCount === 1) {
        console.log('Processing as single file')
        // Update progress for parsing - ensure total is always 1 for single file
        setProgress({ 
          current: 0, 
          total: 1, 
          stage: 'Parsing statements...' 
        })
        const storagePath = uploadResult.uploaded[0].storage_path
        const filename = uploadResult.uploaded[0].filename || 'Unknown file'
        
        try {
          const parseResult = await parseStatement(storagePath, bank, false)
          
          if (parseResult.is_duplicate) {
            // Show duplicate confirmation dialog
            setDuplicateInfo({
              storagePath,
              statementId: parseResult.statement?.id || '',
              duplicateInfo: parseResult.duplicate_info,
              message: parseResult.message || 'A duplicate statement was found'
            })
            setLoading(false)
            setProgress(null)
            return
          }
          
          // No duplicate, proceed normally
          // Update progress to show completion
          setProgress({ 
            current: 1, 
            total: 1, 
            stage: 'Parsing statements...' 
          })
          
          queryClient.invalidateQueries({ queryKey: ['transactions'] })
          queryClient.invalidateQueries({ queryKey: ['insights'] })
          
          setResults({
            successful: 1,
            failed: 0,
            errors: []
          })
          
          setSuccess(true)
          
          // Clear progress after a short delay to show completion
          setTimeout(() => {
            setProgress(null)
          }, 500)
          
          setTimeout(() => {
            router.push('/')
          }, 3000)
          return
        } catch (err: any) {
          // Single file parse failed - show error and stop
          // IMPORTANT: Return early to prevent batch processing
          const errorMessage = err.message || 'Parse failed'
          console.error('Single file parse error:', errorMessage)
          setResults({
            successful: 0,
            failed: 1,
            errors: [{
              filename: filename,
              error: errorMessage
            }]
          })
          setSuccess(false)
          setProgress(null)
          setLoading(false)
          return // CRITICAL: Must return here to prevent batch processing
        }
      }
      
      // Batch processing for multiple files ONLY
      // If we reach here, it means uploadedCount !== 1 OR fileCount !== 1
      // Single file should have returned above
      console.log('Processing as batch:', { uploadedCount, fileCount })
      
      // Update progress for parsing - use uploadedCount, not fileCount
      setProgress({ 
        current: 0, 
        total: uploadedCount, 
        stage: 'Parsing statements...' 
      })
      
      const storagePaths = uploadResult.uploaded.map(u => u.storage_path)
      const parseResult = await parseStatementsBatch(storagePaths, bank)
      
      // Update progress to show completion - ensure we don't exceed total
      setProgress({ 
        current: Math.min(parseResult.successful, uploadedCount), 
        total: uploadedCount, 
        stage: 'Parsing statements...' 
      })
      
      // Check for duplicates in batch result
      if (parseResult.duplicates && parseResult.duplicates.length > 0) {
        // Store batch results for later (after duplicates are handled)
        setBatchResults({
          successful: parseResult.successful,
          failed: parseResult.failed - parseResult.duplicates.length + uploadResult.failed, // Don't count duplicates as failed yet
          errors: [
            ...uploadResult.errors.map(e => ({ filename: e.filename, error: e.error })),
            ...parseResult.errors.map(e => ({ filename: e.storage_path, error: e.error }))
          ]
        })
        
        // Show dialog for first duplicate
        const firstDuplicate = parseResult.duplicates[0]
        setDuplicateInfo({
          storagePath: firstDuplicate.storage_path,
          statementId: firstDuplicate.statement_id,
          duplicateInfo: firstDuplicate.duplicate_info,
          message: firstDuplicate.message
        })
        // Store remaining duplicates for later (map to camelCase)
        if (parseResult.duplicates.length > 1) {
          setPendingDuplicates(parseResult.duplicates.slice(1).map(d => ({
            storagePath: d.storage_path,
            statementId: d.statement_id,
            filename: d.filename,
            duplicateInfo: d.duplicate_info,
            message: d.message
          })))
        }
        setLoading(false)
        setProgress(null)
        return
      }
      
      // Invalidate transactions queries so dashboard refreshes
      queryClient.invalidateQueries({ queryKey: ['transactions'] })
      queryClient.invalidateQueries({ queryKey: ['insights'] })
      
      // Combine errors from upload and parse, but deduplicate by filename
      const allErrors: Array<{ filename: string; error: string }> = []
      const seenFiles = new Set<string>()
      
      // Add upload errors first
      uploadResult.errors.forEach(e => {
        if (!seenFiles.has(e.filename)) {
          allErrors.push({ filename: e.filename, error: e.error })
          seenFiles.add(e.filename)
        }
      })
      
      // Add parse errors, but skip if we already have an error for this file
      parseResult.errors.forEach(e => {
        const filename = (e as any).filename || (e.storage_path ? e.storage_path.split("/").pop() : 'Unknown file') || 'Unknown file'
        if (!seenFiles.has(filename)) {
          allErrors.push({ filename, error: e.error })
          seenFiles.add(filename)
        } else {
          // If we already have an error for this file, combine the errors
          const existingError = allErrors.find(err => err.filename === filename)
          if (existingError && existingError.error !== e.error) {
            // Only combine if errors are different
            existingError.error = `${existingError.error}\n\nAlso: ${e.error}`
          }
        }
      })
      
      setResults({
        successful: parseResult.successful,
        failed: allErrors.length, // Use actual error count, not sum
        errors: allErrors
      })
      
      setSuccess(true)
      setProgress(null)
      
      // Redirect to dashboard after a delay (only if no errors)
      if (parseResult.failed === 0) {
        setTimeout(() => {
          router.push('/')
        }, 3000)
      }
    } catch (err: any) {
      setError(err.message || 'Upload failed')
      setProgress(null)
    } finally {
      setLoading(false)
    }
  }
  
  const handleDuplicateConfirm = async (proceed: boolean) => {
    if (!duplicateInfo) return
    
    if (!proceed) {
      // User cancelled - mark this statement as error and move to next duplicate or finish
      // Note: We'll let the statement remain in "uploaded" status, it just won't be parsed
      
      // Move to next duplicate or finish
      if (pendingDuplicates.length > 0) {
        const nextDuplicate = pendingDuplicates[0]
        setDuplicateInfo({
          storagePath: nextDuplicate.storagePath,
          statementId: nextDuplicate.statementId,
          duplicateInfo: nextDuplicate.duplicateInfo,
          message: nextDuplicate.message
        })
        setPendingDuplicates(pendingDuplicates.slice(1))
      } else {
        setDuplicateInfo(null)
        setPendingDuplicates([])
        setFiles([])
      }
      return
    }
    
    // User confirmed - proceed with force_duplicate=true
    setLoading(true)
    setProgress({ current: 0, total: 1, stage: 'Processing duplicate statement...' })
    
    try {
      const parseResult = await parseStatement(duplicateInfo.storagePath, bank, true)
      
      queryClient.invalidateQueries({ queryKey: ['transactions'] })
      queryClient.invalidateQueries({ queryKey: ['insights'] })
      
      // Move to next duplicate or finish
      if (pendingDuplicates.length > 0) {
        const nextDuplicate = pendingDuplicates[0]
        setDuplicateInfo({
          storagePath: nextDuplicate.storagePath,
          statementId: nextDuplicate.statementId,
          duplicateInfo: nextDuplicate.duplicateInfo,
          message: nextDuplicate.message
        })
        setPendingDuplicates(pendingDuplicates.slice(1))
        setLoading(false)
        setProgress(null)
      } else {
        // All duplicates processed - show batch results if available
        if (batchResults) {
          setResults(batchResults)
          setSuccess(true)
          setBatchResults(null)
        } else {
          // Single file upload
          setResults({
            successful: 1,
            failed: 0,
            errors: []
          })
          setSuccess(true)
        }
        
        setDuplicateInfo(null)
        setPendingDuplicates([])
        setProgress(null)
        
        // Invalidate queries
        queryClient.invalidateQueries({ queryKey: ['transactions'] })
        queryClient.invalidateQueries({ queryKey: ['insights'] })
        
        setTimeout(() => {
          router.push('/')
        }, 3000)
      }
    } catch (err: any) {
      setError(err.message || 'Failed to process duplicate statement')
      setDuplicateInfo(null)
      setPendingDuplicates([])
      setProgress(null)
      setLoading(false)
    }
  }
  
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-900 mb-2">Upload Statements</h1>
        <p className="text-gray-600">Upload multiple bank statements (PDF or CSV) - up to 50 files at once</p>
      </div>
      
      <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
        <label className="block text-sm font-semibold text-gray-900 mb-4">
          Select Bank
        </label>
        <select
          value={bank}
          onChange={(e) => setBank(e.target.value as Bank)}
          className="w-full rounded-xl border-2 border-gray-200 px-4 py-3 text-base focus:border-blue-500 focus:ring-2 focus:ring-blue-200 outline-none transition bg-white"
        >
          <option value="S-Pankki">S-Pankki</option>
          <option value="Nordea">Nordea</option>
          <option value="OP">OP</option>
          <option value="Danske Bank">Danske Bank</option>
          <option value="Other">Other</option>
        </select>
      </div>
      
      <div
        {...getRootProps()}
        className={`border-2 border-dashed rounded-2xl p-12 text-center cursor-pointer transition-all ${
          isDragActive
            ? 'border-blue-500 bg-blue-50 scale-[1.02]'
            : 'border-gray-300 hover:border-blue-400 hover:bg-gray-50'
        } ${files.length > 0 ? 'border-green-500 bg-green-50' : ''}`}
      >
        <input {...getInputProps()} />
        {files.length > 0 ? (
          <div className="space-y-4">
            <CheckCircleIcon className="w-16 h-16 text-green-600 mx-auto" />
            <div>
              <p className="text-gray-900 font-semibold text-lg">
                {files.length} file{files.length !== 1 ? 's' : ''} selected
              </p>
              <p className="text-sm text-gray-600 mt-2">
                Total: {(files.reduce((sum, f) => sum + f.size, 0) / 1024 / 1024).toFixed(2)} MB
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="w-16 h-16 mx-auto bg-gradient-to-br from-blue-500 to-indigo-600 rounded-2xl flex items-center justify-center">
              <ArrowUpTrayIcon className="w-8 h-8 text-white" />
            </div>
            <div>
              <p className="text-gray-900 font-semibold text-lg">
                {isDragActive
                  ? 'Drop files here'
                  : 'Drag & drop PDF or CSV files here'}
              </p>
              <p className="text-gray-600 mt-2">or click to browse (up to 50 files)</p>
            </div>
          </div>
        )}
      </div>
      
      {/* File list */}
      {files.length > 0 && (
        <div className="bg-white rounded-2xl shadow-lg border border-gray-100 p-4 max-h-64 overflow-y-auto">
          <div className="space-y-2">
            {files.map((file, index) => (
              <div key={index} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900 truncate">{file.name}</p>
                  <p className="text-xs text-gray-500">{(file.size / 1024).toFixed(2)} KB</p>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    removeFile(index)
                  }}
                  className="ml-3 p-1 text-red-600 hover:bg-red-50 rounded transition-colors"
                  title="Remove file"
                >
                  <XMarkIcon className="w-5 h-5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
      
      {/* Progress indicator */}
      {progress && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
          <div className="flex items-center justify-between mb-2">
            <p className="text-blue-900 font-medium">{progress.stage}</p>
            <p className="text-blue-700 text-sm">
              {Math.min(progress.current, progress.total)} / {progress.total}
            </p>
          </div>
          <div className="w-full bg-blue-200 rounded-full h-2 overflow-hidden">
            <div
              className="bg-blue-600 h-2 rounded-full transition-all duration-300"
              style={{ 
                width: `${Math.min((progress.current / progress.total) * 100, 100)}%`,
                maxWidth: '100%'
              }}
            ></div>
          </div>
        </div>
      )}
      
      {error && (
        <div className="bg-red-50 border-2 border-red-400 rounded-xl p-4">
          <div className="flex items-start gap-3">
            <ExclamationTriangleIcon className="w-6 h-6 text-red-600 flex-shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="text-red-900 font-semibold mb-1">Error</p>
              <p className="text-red-800 whitespace-pre-wrap">{error}</p>
            </div>
          </div>
        </div>
      )}
      
      {/* Duplicate Confirmation Dialog */}
      {duplicateInfo && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-4">
              <div className="flex-shrink-0">
                <ExclamationTriangleIcon className="w-8 h-8 text-yellow-600" />
              </div>
              <div className="flex-1">
                <h3 className="text-xl font-bold text-gray-900 mb-2">Duplicate Statement Detected</h3>
                <p className="text-gray-700 mb-4">{duplicateInfo.message}</p>
                {duplicateInfo.duplicateInfo && (
                  <div className="bg-gray-50 rounded-lg p-3 mb-4">
                    <p className="text-sm text-gray-600">
                      <span className="font-semibold">Existing statement:</span> {duplicateInfo.duplicateInfo.filename}
                    </p>
                    {duplicateInfo.duplicateInfo.period_start && duplicateInfo.duplicateInfo.period_end && (
                      <p className="text-sm text-gray-600 mt-1">
                        <span className="font-semibold">Period:</span> {duplicateInfo.duplicateInfo.period_start} to {duplicateInfo.duplicateInfo.period_end}
                      </p>
                    )}
                  </div>
                )}
                {pendingDuplicates.length > 0 && (
                  <div className="bg-blue-50 border border-blue-200 rounded-lg p-2 mb-4">
                    <p className="text-sm text-blue-800">
                      <span className="font-semibold">{pendingDuplicates.length} more duplicate{pendingDuplicates.length !== 1 ? 's' : ''}</span> will be shown after this one.
                    </p>
                  </div>
                )}
                <p className="text-sm text-gray-600 mb-4">
                  Do you want to continue and import this statement anyway? This may create duplicate transactions.
                </p>
                <div className="flex gap-3">
                  <button
                    onClick={() => handleDuplicateConfirm(false)}
                    className="flex-1 px-4 py-2 bg-gray-200 text-gray-800 rounded-xl hover:bg-gray-300 font-semibold transition-colors"
                  >
                    Skip
                  </button>
                  <button
                    onClick={() => handleDuplicateConfirm(true)}
                    className="flex-1 px-4 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-xl hover:from-blue-700 hover:to-indigo-700 font-semibold transition-all"
                  >
                    Continue Anyway
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {success && results && (
        <div className="bg-green-50 border border-green-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-3">
            <CheckCircleIcon className="w-6 h-6 text-green-600" />
            <p className="text-green-800 font-medium">
              Successfully processed {results.successful} file{results.successful !== 1 ? 's' : ''}!
            </p>
          </div>
          {results.failed > 0 && (
            <div className="bg-red-50 border-2 border-red-300 rounded-lg p-4">
              <div className="flex items-center gap-2 mb-3">
                <ExclamationTriangleIcon className="w-5 h-5 text-red-600" />
                <p className="text-red-800 font-semibold text-base">
                  {results.failed} file{results.failed !== 1 ? 's' : ''} failed to process
                </p>
              </div>
              {results.errors.length > 0 && (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {results.errors.map((err, idx) => {
                    // Check if this is a bank validation error (more prominent)
                    const isBankError = err.error.includes('appears to be') || err.error.includes('not an OP statement') || err.error.includes('not an S-Pankki statement')
                    return (
                      <div 
                        key={idx} 
                        className={`p-3 rounded-lg ${isBankError ? 'bg-red-100 border-2 border-red-400' : 'bg-yellow-50 border border-yellow-200'}`}
                      >
                        <p className={`font-semibold mb-1 ${isBankError ? 'text-red-900 text-sm' : 'text-yellow-800 text-xs'}`}>
                          {err.filename}
                        </p>
                        <p className={`whitespace-pre-wrap ${isBankError ? 'text-red-800 text-sm' : 'text-yellow-700 text-xs'}`}>
                          {err.error}
                        </p>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}
          {results.failed === 0 && (
            <p className="text-green-700 text-sm">Redirecting to dashboard...</p>
          )}
          {results.failed > 0 && (
            <p className="text-red-700 text-sm font-medium mt-2">
              Please fix the errors above before continuing.
            </p>
          )}
        </div>
      )}
      
      {files.length > 0 && !success && !duplicateInfo && (
        <button
          onClick={handleUpload}
          disabled={loading}
          className="w-full px-6 py-4 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-xl hover:from-blue-700 hover:to-indigo-700 disabled:opacity-50 font-semibold shadow-lg transition-all transform hover:scale-[1.02]"
        >
          {loading ? (
            <span className="flex items-center justify-center gap-2">
              <svg className="animate-spin h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
              Processing {files.length} file{files.length !== 1 ? 's' : ''}...
            </span>
          ) : (
            `Upload & Parse ${files.length} File${files.length !== 1 ? 's' : ''}`
          )}
        </button>
      )}
    </div>
  )
}

export default function UploadPage() {
  return (
    <ProtectedRoute>
      <UploadContent />
    </ProtectedRoute>
  )
}
