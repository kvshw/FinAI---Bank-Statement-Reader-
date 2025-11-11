-- FinAI Database Schema
-- Run this in your Supabase SQL editor

-- Enable UUID extension
create extension if not exists "uuid-ossp";

-- Profiles table (extends auth.users)
create table if not exists profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  currency text default 'EUR',
  locale text default 'fi-FI',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Statements table
create table if not exists statements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  filename text not null,
  storage_path text, -- Path in Supabase Storage
  uploaded_at timestamptz default now(),
  source_bank text, -- 'S-Pankki', 'Nordea', 'OP', etc.
  period_start date,
  period_end date,
  raw_meta jsonb,
  status text default 'parsed' check (status in ('uploaded', 'parsing', 'parsed', 'error')),
  parse_error text,
  created_at timestamptz default now()
);

create index idx_statements_user_id on statements(user_id);
create index idx_statements_uploaded_at on statements(uploaded_at desc);

-- Transactions table
create table if not exists transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  statement_id uuid references statements(id) on delete set null,
  txn_date date not null,
  description text not null,
  amount numeric not null, -- negative for expense, positive for income
  currency text default 'EUR',
  category text default 'Uncategorized',
  subcategory text,
  merchant text,
  balance_after numeric,
  was_ai_categorized boolean default false,
  txid text, -- Transaction ID from bank statement
  source_bank text, -- Bank name: 'S-Pankki', 'OP', 'Nordea', etc.
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index idx_transactions_user_id on transactions(user_id);
create index idx_transactions_user_date on transactions(user_id, txn_date desc);
create index idx_transactions_user_category on transactions(user_id, category);
create index idx_transactions_statement_id on transactions(statement_id);
create index idx_transactions_source_bank on transactions(source_bank);

-- Subscriptions table (Stripe integration)
create table if not exists subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  plan text default 'free' check (plan in ('free', 'pro', 'premium')),
  status text default 'inactive' check (status in ('active', 'inactive', 'canceled', 'past_due')),
  current_period_end timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index idx_subscriptions_stripe_customer on subscriptions(stripe_customer_id);
create index idx_subscriptions_stripe_subscription on subscriptions(stripe_subscription_id);

-- Row Level Security (RLS) Policies

-- Enable RLS
alter table profiles enable row level security;
alter table statements enable row level security;
alter table transactions enable row level security;
alter table subscriptions enable row level security;

-- Profiles policies
create policy "Users can view own profile"
  on profiles for select
  using (auth.uid() = user_id);

create policy "Users can update own profile"
  on profiles for update
  using (auth.uid() = user_id);

create policy "Users can insert own profile"
  on profiles for insert
  with check (auth.uid() = user_id);

-- Statements policies
create policy "Users can view own statements"
  on statements for select
  using (auth.uid() = user_id);

create policy "Users can insert own statements"
  on statements for insert
  with check (auth.uid() = user_id);

create policy "Users can update own statements"
  on statements for update
  using (auth.uid() = user_id);

create policy "Users can delete own statements"
  on statements for delete
  using (auth.uid() = user_id);

-- Transactions policies
create policy "Users can view own transactions"
  on transactions for select
  using (auth.uid() = user_id);

create policy "Users can insert own transactions"
  on transactions for insert
  with check (auth.uid() = user_id);

create policy "Users can update own transactions"
  on transactions for update
  using (auth.uid() = user_id);

create policy "Users can delete own transactions"
  on transactions for delete
  using (auth.uid() = user_id);

-- Subscriptions policies
create policy "Users can view own subscription"
  on subscriptions for select
  using (auth.uid() = user_id);

-- Functions for automatic profile creation
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (user_id, full_name)
  values (new.id, new.raw_user_meta_data->>'full_name');
  return new;
end;
$$ language plpgsql security definer;

-- Trigger to automatically update updated_at timestamp
create or replace function update_updated_at_column()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

-- Apply trigger to transactions table
drop trigger if exists update_transactions_updated_at on transactions;
create trigger update_transactions_updated_at
  before update on transactions
  for each row
  execute function update_updated_at_column();

-- Apply trigger to statements table
drop trigger if exists update_statements_updated_at on statements;
create trigger update_statements_updated_at
  before update on statements
  for each row
  execute function update_updated_at_column();

-- Apply trigger to profiles table
drop trigger if exists update_profiles_updated_at on profiles;
create trigger update_profiles_updated_at
  before update on profiles
  for each row
  execute function update_updated_at_column();

-- Trigger to create profile on user signup
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

