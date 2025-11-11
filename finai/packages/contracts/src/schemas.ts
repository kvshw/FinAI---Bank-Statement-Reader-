// Zod schemas for validation
import { z } from 'zod';

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const TransactionSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid(),
  statement_id: z.string().uuid().optional(),
  txn_date: z.string().regex(isoDateRegex),
  description: z.string().min(1),
  amount: z.number(),
  currency: z.string().default('EUR'),
  category: z.string().default('Uncategorized'),
  subcategory: z.string().optional(),
  merchant: z.string().optional(),
  balance_after: z.number().optional(),
  was_ai_categorized: z.boolean().default(false),
  txid: z.string().optional(),
  source_bank: z.string().optional(), // Bank name: 'S-Pankki', 'OP', 'Nordea', etc.
  created_at: z.string(),
  updated_at: z.string(),
});

export const StatementSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid(),
  filename: z.string().min(1),
  storage_path: z.string().optional(),
  uploaded_at: z.string(),
  source_bank: z.string(),
  period_start: z.string().regex(isoDateRegex).optional(),
  period_end: z.string().regex(isoDateRegex).optional(),
  raw_meta: z.record(z.unknown()).optional(),
  status: z.enum(['uploaded', 'parsing', 'parsed', 'error']),
  parse_error: z.string().optional(),
  created_at: z.string(),
});

export const InsightSchema = z.object({
  id: z.string().uuid().optional(),
  month: z.string().regex(/^\d{4}-\d{2}$/), // YYYY-MM
  summary: z.string(),
  highlights: z.array(z.string()),
  savings_opportunities: z.array(z.string()),
});

export const ReportRequestSchema = z.object({
  range: z.object({
    from: z.string().regex(isoDateRegex),
    to: z.string().regex(isoDateRegex),
  }),
});

export const ParseResponseSchema = z.object({
  statement: StatementSchema,
  transactions: z.array(TransactionSchema),
});

export const SubscriptionSchema = z.object({
  user_id: z.string().uuid(),
  stripe_customer_id: z.string().optional(),
  stripe_subscription_id: z.string().optional(),
  plan: z.enum(['free', 'pro', 'premium']),
  status: z.enum(['active', 'inactive', 'canceled', 'past_due']),
  current_period_end: z.string().optional(),
});

