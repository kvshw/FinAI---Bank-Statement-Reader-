'use client';

import { useState, useMemo } from 'react';
import { createSupabaseClient } from '@/lib/supabase/client';
import { format } from 'date-fns';

interface Transaction {
  id: string;
  date: string;
  name: string;
  amount_eur: number;
  currency: string;
  txid?: string;
  corrected: boolean;
}

interface TransactionTableProps {
  statementId: string;
  initialTransactions: Transaction[];
}

export function TransactionTable({
  statementId,
  initialTransactions,
}: TransactionTableProps) {
  const [transactions, setTransactions] = useState<Transaction[]>(initialTransactions);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editedTransaction, setEditedTransaction] = useState<Transaction | null>(null);
  const [saving, setSaving] = useState(false);
  const supabase = useMemo(() => createSupabaseClient(), []);

  const handleEdit = (tx: Transaction) => {
    setEditingId(tx.id);
    setEditedTransaction({ ...tx });
  };

  const handleSave = async () => {
    if (!editedTransaction) return;

    setSaving(true);
    try {
      const { error } = await supabase
        .from('transactions')
        .update({
          date: editedTransaction.date,
          name: editedTransaction.name,
          amount_eur: editedTransaction.amount_eur,
          corrected: true,
        })
        .eq('id', editedTransaction.id);

      if (error) throw error;

      setTransactions((prev) =>
        prev.map((tx) => (tx.id === editedTransaction.id ? editedTransaction : tx))
      );
      setEditingId(null);
      setEditedTransaction(null);
    } catch (err) {
      console.error('Error updating transaction:', err);
      alert('Failed to update transaction');
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setEditingId(null);
    setEditedTransaction(null);
  };

  return (
    <div className="overflow-x-auto overflow-y-auto max-h-[calc(100vh-400px)]">
      <table className="w-full border-collapse border border-gray-300">
        <thead className="sticky top-0 z-10">
          <tr className="bg-gray-100">
            <th className="border border-gray-300 px-4 py-2 text-left bg-gray-100">Date</th>
            <th className="border border-gray-300 px-4 py-2 text-left bg-gray-100">Name</th>
            <th className="border border-gray-300 px-4 py-2 text-right bg-gray-100">Amount</th>
            <th className="border border-gray-300 px-4 py-2 text-left bg-gray-100">TXID</th>
            <th className="border border-gray-300 px-4 py-2 text-left bg-gray-100">Actions</th>
          </tr>
        </thead>
        <tbody>
          {transactions.map((tx) => (
            <tr
              key={tx.id}
              className={`hover:bg-gray-50 ${tx.corrected ? 'bg-yellow-50' : ''}`}
            >
              {editingId === tx.id && editedTransaction ? (
                <>
                  <td className="border border-gray-300 px-4 py-2">
                    <input
                      type="date"
                      value={editedTransaction.date}
                      onChange={(e) =>
                        setEditedTransaction({
                          ...editedTransaction,
                          date: e.target.value,
                        })
                      }
                      className="w-full rounded border border-gray-300 px-2 py-1"
                    />
                  </td>
                  <td className="border border-gray-300 px-4 py-2">
                    <input
                      type="text"
                      value={editedTransaction.name}
                      onChange={(e) =>
                        setEditedTransaction({
                          ...editedTransaction,
                          name: e.target.value,
                        })
                      }
                      className="w-full rounded border border-gray-300 px-2 py-1"
                    />
                  </td>
                  <td className="border border-gray-300 px-4 py-2">
                    <input
                      type="number"
                      step="0.01"
                      value={editedTransaction.amount_eur}
                      onChange={(e) =>
                        setEditedTransaction({
                          ...editedTransaction,
                          amount_eur: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-full rounded border border-gray-300 px-2 py-1 text-right"
                    />
                  </td>
                  <td className="border border-gray-300 px-4 py-2 font-mono text-sm">
                    {tx.txid || '-'}
                  </td>
                  <td className="border border-gray-300 px-4 py-2">
                    <div className="flex space-x-2">
                      <button
                        onClick={handleSave}
                        disabled={saving}
                        className="text-blue-600 hover:underline text-sm disabled:opacity-50"
                      >
                        {saving ? 'Saving...' : 'Save'}
                      </button>
                      <button
                        onClick={handleCancel}
                        className="text-gray-600 hover:underline text-sm"
                      >
                        Cancel
                      </button>
                    </div>
                  </td>
                </>
              ) : (
                <>
                  <td className="border border-gray-300 px-4 py-2">
                    {format(new Date(tx.date), 'MMM d, yyyy')}
                  </td>
                  <td className="border border-gray-300 px-4 py-2">{tx.name}</td>
                  <td
                    className={`border border-gray-300 px-4 py-2 text-right ${
                      tx.amount_eur >= 0 ? 'text-green-600' : 'text-red-600'
                    }`}
                  >
                    €{tx.amount_eur.toFixed(2)}
                  </td>
                  <td className="border border-gray-300 px-4 py-2 font-mono text-sm">
                    {tx.txid || '-'}
                  </td>
                  <td className="border border-gray-300 px-4 py-2">
                    <button
                      onClick={() => handleEdit(tx)}
                      className="text-blue-600 hover:underline text-sm"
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

