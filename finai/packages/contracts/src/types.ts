// Shared TypeScript types for FinAI

export interface Transaction {
  id: string;
  user_id: string;
  statement_id?: string;
  txn_date: string; // ISO date: YYYY-MM-DD
  description: string;
  amount: number; // negative for expense, positive for income
  currency: string;
  category: string;
  subcategory?: string;
  merchant?: string;
  balance_after?: number;
  was_ai_categorized: boolean;
  txid?: string;
  source_bank?: string; // Bank name: 'S-Pankki', 'OP', 'Nordea', etc.
  created_at: string;
  updated_at: string;
}

export interface Statement {
  id: string;
  user_id: string;
  filename: string;
  storage_path?: string;
  uploaded_at: string;
  source_bank: string;
  period_start?: string;
  period_end?: string;
  raw_meta?: Record<string, unknown>;
  status: 'uploaded' | 'parsing' | 'parsed' | 'error';
  parse_error?: string;
  created_at: string;
}

export interface Insight {
  id?: string;
  month: string; // YYYY-MM
  summary: string;
  highlights: string[];
  savings_opportunities: string[];
}

export interface ReportRequest {
  range: {
    from: string; // ISO date
    to: string; // ISO date
  };
}

export interface ParseResponse {
  statement: Statement;
  transactions: Transaction[];
}

export interface Subscription {
  user_id: string;
  stripe_customer_id?: string;
  stripe_subscription_id?: string;
  plan: 'free' | 'pro' | 'premium';
  status: 'active' | 'inactive' | 'canceled' | 'past_due';
  current_period_end?: string;
}

export interface Profile {
  user_id: string;
  full_name?: string;
  currency: string;
  locale: string;
  created_at: string;
  updated_at: string;
}

