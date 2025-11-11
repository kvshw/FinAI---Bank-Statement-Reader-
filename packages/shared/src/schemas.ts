import { z } from 'zod';

// ISO date string (yyyy-mm-dd)
const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const TransactionDraftSchema = z.object({
  txid: z.string().optional(),
  date: z.string().regex(isoDateRegex, 'Date must be in ISO format (yyyy-mm-dd)'),
  name: z.string().min(1, 'Name is required'),
  amountEur: z.number(),
  currency: z.string().default('EUR'),
  sourceLine: z.string().optional(),
});

export const PeriodSchema = z.object({
  start: z.string().regex(isoDateRegex),
  end: z.string().regex(isoDateRegex),
});

export const ParseResultSchema = z.object({
  period: PeriodSchema.optional(),
  transactions: z.array(TransactionDraftSchema),
});

export const TransactionSchema = z.object({
  id: z.string().uuid().optional(),
  statementId: z.string().uuid(),
  userId: z.string().uuid(),
  txid: z.string().optional(),
  date: z.string().regex(isoDateRegex),
  name: z.string().min(1),
  amountEur: z.number(),
  currency: z.string().default('EUR'),
  corrected: z.boolean().default(false),
  sourceLine: z.string().optional(),
});

export const StatementSchema = z.object({
  id: z.string().uuid().optional(),
  userId: z.string().uuid(),
  bank: z.string().default('S-Pankki'),
  periodStart: z.string().regex(isoDateRegex).optional(),
  periodEnd: z.string().regex(isoDateRegex).optional(),
  storagePath: z.string().optional(),
  fileName: z.string().min(1),
  parseConfidence: z.number().min(0).max(1).optional(),
  parsedJson: z.unknown().optional(),
});

