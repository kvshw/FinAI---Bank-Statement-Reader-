-- Enable UUID extension
create extension if not exists "uuid-ossp";

-- Profiles table (extends auth.users)
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  created_at timestamptz default now()
);

-- Statements table
create table public.statements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  bank text not null default 'S-Pankki',
  period_start date,
  period_end date,
  file_name text not null,
  file_bytes bytea, -- optional; we may store or skip; if skipping, store path
  storage_path text, -- e.g., /storage/statements/<uuid>.pdf
  parsed_json jsonb, -- original raw parse
  parse_confidence numeric, -- 0..1
  created_at timestamptz default now()
);

-- Transactions table
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  statement_id uuid not null references public.statements(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  txid text,       -- long numeric tx id from PDF row
  date date not null,
  name text not null,
  amount_eur numeric not null,
  currency text default 'EUR',
  source_line text, -- raw row text
  corrected boolean default false,
  created_at timestamptz default now()
);

-- Ground truth pages for training
create table public.ground_truth_pages (
  id uuid primary key default gen_random_uuid(),
  statement_id uuid not null references public.statements(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  page_num int not null,
  page_image_path text,       -- cached 1200px image
  target_json jsonb not null, -- curated per-page JSON for model training
  created_at timestamptz default now()
);

-- Indexes
create index idx_transactions_user_date on public.transactions (user_id, date);
create index idx_transactions_statement on public.transactions (statement_id);
create index idx_statements_user_created on public.statements (user_id, created_at desc);

-- Row Level Security
alter table public.profiles enable row level security;
alter table public.statements enable row level security;
alter table public.transactions enable row level security;
alter table public.ground_truth_pages enable row level security;

-- RLS Policies
create policy "profiles is self" on public.profiles
  for all using (auth.uid() = id);

create policy "statements is owner" on public.statements
  for all using (auth.uid() = user_id);

create policy "transactions is owner" on public.transactions
  for all using (auth.uid() = user_id);

create policy "gt pages is owner" on public.ground_truth_pages
  for all using (auth.uid() = user_id);

-- Function to automatically create profile on user signup
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$ language plpgsql security definer;

-- Trigger to call the function when a new user is created
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

