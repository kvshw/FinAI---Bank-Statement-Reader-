export interface Transaction {
  id?: string;
  statementId: string;
  userId: string;
  txid?: string;
  date: string; // ISO date: yyyy-mm-dd
  name: string;
  amountEur: number;
  currency: string;
  corrected: boolean;
  sourceLine?: string;
}

export interface Statement {
  id?: string;
  userId: string;
  bank: string;
  periodStart?: string; // ISO date
  periodEnd?: string; // ISO date
  storagePath?: string;
  fileName: string;
  parseConfidence?: number;
  parsedJson?: unknown;
}

export interface ParseResult {
  period?: {
    start: string; // ISO date
    end: string; // ISO date
  };
  transactions: TransactionDraft[];
}

export interface TransactionDraft {
  txid?: string;
  date: string; // ISO date
  name: string;
  amountEur: number;
  currency: string;
  sourceLine?: string;
}

export interface Period {
  start: string; // ISO date
  end: string; // ISO date
}

