'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { format } from 'date-fns';
import { parseStatement } from '@/lib/api';
import { TransactionDraft, ParseResult } from '@bank-statement-reader/shared';
import { ExtractedTable } from '@/components/ExtractedTable';
import { UploadDropzone } from '@/components/UploadDropzone';
import { PDFViewer } from '@/components/PDFViewer';
import { saveStatement } from '@/app/actions';

type Bank = 'S-Pankki' | 'Nordea' | 'OP' | 'Danske Bank' | 'Aktia' | 'Other';

export default function NewStatementPage() {
  const [file, setFile] = useState<File | null>(null);
  const [bank, setBank] = useState<Bank>('S-Pankki');
  const [parseResult, setParseResult] = useState<ParseResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showPDF, setShowPDF] = useState(true);
  const router = useRouter();

  const handleFileSelect = async (selectedFile: File) => {
    setFile(selectedFile);
    // Don't parse yet - wait for bank selection
  };

  const handleParse = async () => {
    if (!file) return;

    setLoading(true);
    setError(null);

    try {
      const result = await parseStatement(file, bank);
      console.log('Parse result:', result);
      
      if (!result || !result.transactions || result.transactions.length === 0) {
        setError(`No transactions found in the PDF. Please check if the PDF is a valid ${bank} statement.`);
        return;
      }
      
      setParseResult(result);
    } catch (err: any) {
      console.error('Parse error:', err);
      setError(err.message || 'Failed to parse PDF. Please check the browser console for details.');
    } finally {
      setLoading(false);
    }
  };

  const handleTransactionsChange = (transactions: TransactionDraft[]) => {
    if (parseResult) {
      setParseResult({
        ...parseResult,
        transactions,
      });
    }
  };

  const exportCSV = () => {
    if (!parseResult || parseResult.transactions.length === 0) {
      alert('No transactions to export');
      return;
    }

    const escapeCSVField = (field: string | number): string => {
      const str = String(field);
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const headers = ['Date', 'Name', 'Amount (EUR)', 'Currency', 'TXID'];
    const rows = parseResult.transactions.map((tx) => [
      tx.date,
      tx.name,
      tx.amountEur.toFixed(2),
      tx.currency || 'EUR',
      tx.txid || '',
    ]);

    const csvRows = [
      headers.map(escapeCSVField).join(','),
      ...rows.map((row) => row.map(escapeCSVField).join(',')),
    ];

    const csv = csvRows.join('\n');
    const BOM = '\uFEFF';
    const blob = new Blob([BOM + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const fileName = file?.name ? file.name.replace('.pdf', '') : 'transactions';
    a.download = `${fileName}_${format(new Date(), 'yyyy-MM-dd')}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSave = async () => {
    if (!file || !parseResult) return;

    setSaving(true);
    setError(null);

    try {
      const result = await saveStatement(file.name, bank, parseResult);
      if (result.success) {
        // Redirect to statements page after successful save
        router.push('/statements');
        router.refresh();
      }
    } catch (err: any) {
      setError(err.message || 'Failed to save statement');
      setSaving(false);
    }
  };

  return (
    <div className="w-full px-2 sm:px-4 lg:px-6 py-6">
      <div className="mb-8">
        <h1 className="text-4xl font-bold text-gray-900 mb-2">Upload Statement</h1>
        <p className="text-gray-600">Upload and parse your bank statement PDF</p>
      </div>

      {!parseResult ? (
        <div className="space-y-6">
          {/* Bank Selection Card */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
            <label htmlFor="bank" className="block text-lg font-semibold text-gray-900 mb-4">
              Select Bank
            </label>
            <div className="flex items-center gap-4">
              <select
                id="bank"
                value={bank}
                onChange={(e) => setBank(e.target.value as Bank)}
                className="flex-1 rounded-lg border-2 border-gray-300 px-4 py-3 text-base focus:border-blue-500 focus:ring-2 focus:ring-blue-200 outline-none transition bg-white"
              >
                <option value="S-Pankki">S-Pankki</option>
                <option value="Nordea">Nordea</option>
                <option value="OP">OP</option>
                <option value="Danske Bank">Danske Bank</option>
                <option value="Aktia">Aktia</option>
                <option value="Other">Other</option>
              </select>
              <div className="flex-shrink-0">
                <span className={`px-4 py-2 rounded-lg text-sm font-medium ${
                  bank === 'S-Pankki' 
                    ? 'bg-blue-100 text-blue-700' 
                    : 'bg-gray-100 text-gray-600'
                }`}>
                  {bank === 'S-Pankki' ? '✓ Optimized' : 'Generic'}
                </span>
              </div>
            </div>
            <p className="text-sm text-gray-600 mt-3">
              {bank === 'S-Pankki' 
                ? 'S-Pankki-specific parsing will be applied for better accuracy.'
                : 'Generic parsing will be used. Custom parsers can be added later.'}
            </p>
          </div>

          {/* Upload Zone */}
          <UploadDropzone onFileSelect={handleFileSelect} disabled={loading} />
          
          {/* File Selected Card */}
          {file && (
            <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 rounded-xl p-6 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="bg-blue-100 rounded-lg p-3">
                    <svg className="w-6 h-6 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                  </div>
                  <div>
                    <p className="text-sm font-medium text-gray-900">File selected</p>
                    <p className="text-sm text-gray-600">{file.name}</p>
                    <p className="text-xs text-gray-500 mt-1">{(file.size / 1024).toFixed(2)} KB</p>
                  </div>
                </div>
                <button
                  onClick={handleParse}
                  disabled={loading}
                  className="flex items-center gap-2 px-6 py-3 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition shadow-md hover:shadow-lg"
                >
                  {loading ? (
                    <>
                      <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div>
                      <span>Parsing...</span>
                    </>
                  ) : (
                    <>
                      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                      </svg>
                      <span>Parse Statement</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3">
              <svg className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <div>
                <p className="font-medium text-red-800">Error</p>
                <p className="text-sm text-red-700 mt-1">{error}</p>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Success Header */}
          <div className="bg-gradient-to-r from-green-50 to-emerald-50 border border-green-200 rounded-xl p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="bg-green-100 rounded-full p-3">
                  <svg className="w-6 h-6 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <div>
                  <p className="text-lg font-semibold text-gray-900">
                    Found {parseResult.transactions.length} transaction{parseResult.transactions.length !== 1 ? 's' : ''}
                  </p>
                  {parseResult.period && (
                    <p className="text-sm text-gray-600 mt-1">
                      Period: {parseResult.period.start} to {parseResult.period.end}
                    </p>
                  )}
                </div>
              </div>
              <button
                onClick={() => setShowPDF(!showPDF)}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-white border border-gray-300 hover:bg-gray-50 text-sm font-medium transition"
              >
                {showPDF ? (
                  <>
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                    Hide PDF
                  </>
                ) : (
                  <>
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                    </svg>
                    Show PDF
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Main Content Grid */}
          <div className={`grid grid-cols-1 ${showPDF ? 'lg:grid-cols-2' : 'lg:grid-cols-1'} gap-6`}>
            {/* Transactions Table */}
            <div className="order-1">
              <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 mb-4">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-xl font-semibold text-gray-900">Extracted Transactions</h2>
                    <p className="text-sm text-gray-600 mt-1">
                      Review and edit transactions. Use the PDF viewer to verify accuracy.
                    </p>
                  </div>
                  <button
                    onClick={exportCSV}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg bg-green-600 text-white hover:bg-green-700 text-sm font-medium transition shadow-md hover:shadow-lg"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    Export CSV
                  </button>
                </div>
              </div>
              <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                <ExtractedTable
                  transactions={parseResult.transactions}
                  onChange={handleTransactionsChange}
                />
              </div>
            </div>

            {/* PDF Viewer */}
            {showPDF && (
              <div className="order-2 lg:order-2">
                <PDFViewer file={file} />
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex justify-end gap-4 pt-4 border-t border-gray-200">
            <button
              onClick={() => {
                setParseResult(null);
                setFile(null);
                setShowPDF(true);
              }}
              className="px-6 py-2.5 rounded-lg border border-gray-300 hover:bg-gray-50 font-medium transition"
            >
              Start Over
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              className="flex items-center gap-2 px-6 py-2.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed font-semibold transition shadow-md hover:shadow-lg"
            >
              {saving ? (
                <>
                  <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div>
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                  <span>Save Statement</span>
                </>
              )}
            </button>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3">
              <svg className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <div>
                <p className="font-medium text-red-800">Error</p>
                <p className="text-sm text-red-700 mt-1">{error}</p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

