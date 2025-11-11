'use client';

import { useState, useEffect } from 'react';
import { TransactionDraft } from '@bank-statement-reader/shared';
import { format } from 'date-fns';

interface ExtractedTableProps {
  transactions: TransactionDraft[];
  onChange: (transactions: TransactionDraft[]) => void;
}

export function ExtractedTable({ transactions, onChange }: ExtractedTableProps) {
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editedTransactions, setEditedTransactions] =
    useState<TransactionDraft[]>(transactions);

  // Sync transactions when prop changes
  useEffect(() => {
    // Ensure all transactions have required fields with defaults
    const normalizedTransactions = transactions.map((tx) => ({
      ...tx,
      date: tx.date || new Date().toISOString().split('T')[0],
      name: tx.name || '',
      amountEur: tx.amountEur ?? 0,
      currency: tx.currency || 'EUR',
    }));
    setEditedTransactions(normalizedTransactions);
  }, [transactions]);

  const handleEdit = (index: number) => {
    setEditingId(index);
  };

  const handleSave = (index: number) => {
    onChange(editedTransactions);
    setEditingId(null);
  };

  const handleCancel = () => {
    setEditedTransactions(transactions);
    setEditingId(null);
  };

  const handleFieldChange = (
    index: number,
    field: keyof TransactionDraft,
    value: string | number
  ) => {
    const updated = [...editedTransactions];
    updated[index] = { ...updated[index], [field]: value };
    setEditedTransactions(updated);
  };

  return (
    <div className="overflow-x-auto overflow-y-auto max-h-[calc(100vh-300px)]">
      <table className="w-full">
        <thead className="bg-gradient-to-r from-gray-50 to-gray-100 border-b border-gray-200 sticky top-0 z-10">
          <tr>
            <th className="px-6 py-4 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider bg-gray-50">Date</th>
            <th className="px-6 py-4 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider bg-gray-50">Transaction</th>
            <th className="px-6 py-4 text-right text-xs font-semibold text-gray-700 uppercase tracking-wider bg-gray-50">Amount</th>
            <th className="px-6 py-4 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider bg-gray-50">TXID</th>
            <th className="px-6 py-4 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider bg-gray-50">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-200 bg-white">
          {editedTransactions.map((tx, index) => (
            <tr 
              key={index} 
              className={`hover:bg-blue-50 transition-colors duration-150 ${
                editingId === index ? 'bg-blue-50' : ''
              }`}
            >
              {editingId === index ? (
                <>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <input
                      type="date"
                      value={tx.date || ''}
                      onChange={(e) => handleFieldChange(index, 'date', e.target.value)}
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                    />
                  </td>
                  <td className="px-6 py-4">
                    <input
                      type="text"
                      value={tx.name || ''}
                      onChange={(e) => handleFieldChange(index, 'name', e.target.value)}
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                    />
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <input
                      type="number"
                      step="0.01"
                      value={tx.amountEur ?? 0}
                      onChange={(e) =>
                        handleFieldChange(index, 'amountEur', parseFloat(e.target.value) || 0)
                      }
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-right focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                    />
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <input
                      type="text"
                      value={tx.txid || ''}
                      onChange={(e) => handleFieldChange(index, 'txid', e.target.value)}
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm font-mono focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                    />
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex space-x-2">
                      <button
                        onClick={() => handleSave(index)}
                        className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition"
                      >
                        Save
                      </button>
                      <button
                        onClick={handleCancel}
                        className="px-3 py-1.5 rounded-lg border border-gray-300 text-gray-700 text-sm font-medium hover:bg-gray-50 transition"
                      >
                        Cancel
                      </button>
                    </div>
                  </td>
                </>
              ) : (
                <>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="text-sm font-medium text-gray-900">
                      {tx.date ? format(new Date(tx.date), 'MMM d, yyyy') : '-'}
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <div className="text-sm font-medium text-gray-900 max-w-md truncate" title={tx.name || '-'}>
                      {tx.name || '-'}
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-right">
                    <span className={`text-sm font-semibold ${
                      (tx.amountEur ?? 0) >= 0 
                        ? 'text-green-600' 
                        : 'text-red-600'
                    }`}>
                      {(tx.amountEur ?? 0) >= 0 ? '+' : ''}€{Math.abs(tx.amountEur ?? 0).toFixed(2)}
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span className="text-xs font-mono text-gray-500 bg-gray-50 px-2 py-1 rounded">
                      {tx.txid || '-'}
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <button
                      onClick={() => handleEdit(index)}
                      className="px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 text-sm font-medium hover:bg-blue-100 transition"
                    >
                      Edit
                    </button>
                  </td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

