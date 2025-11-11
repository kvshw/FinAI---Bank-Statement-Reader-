-- Add source_bank column to transactions table
-- This allows tracking which bank each transaction came from

-- Add the column if it doesn't exist
alter table transactions 
add column if not exists source_bank text;

-- Create index for filtering by bank
create index if not exists idx_transactions_source_bank on transactions(source_bank);

-- Update existing transactions to have source_bank from their statement
-- This backfills the data for existing transactions
update transactions t
set source_bank = s.source_bank
from statements s
where t.statement_id = s.id
  and t.source_bank is null;

