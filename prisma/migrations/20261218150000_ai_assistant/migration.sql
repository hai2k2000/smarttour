-- Trợ lý AI (bộ khung hai2k2000/aiagent v0.4.0). Bảng nằm trong schema riêng "aiagent" để Prisma (schema public) không quản lý, không đụng bảng nghiệp vụ.
-- Web nối vào bằng search_path=aiagent (apps/web/app/api/aiagent/agent.ts).
CREATE SCHEMA IF NOT EXISTS "aiagent";


create table if not exists aiagent.aiagent_conversations (
  user_id text primary key,
  messages jsonb not null default '[]'::jsonb check (jsonb_typeof(messages) = 'array'),
  updated_at timestamptz not null default now()
);

create table if not exists aiagent.aiagent_memories (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  content text not null check (char_length(content) between 3 and 300),
  source text not null default 'ai' check (source in ('ai', 'user')),
  created_at timestamptz not null default now()
);
create index if not exists aiagent_memories_user_idx on aiagent.aiagent_memories (user_id, created_at);

create table if not exists aiagent.aiagent_settings (
  id boolean primary key default true check (id),
  default_daily_limit integer not null default 100 check (default_daily_limit between 0 and 10000),
  monthly_budget_usd numeric(10,2) check (monthly_budget_usd is null or monthly_budget_usd >= 0),
  stop_when_over_budget boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by text
);
alter table aiagent.aiagent_settings add column if not exists allowed_file_kinds text[] not null default '{}';
insert into aiagent.aiagent_settings (id) values (true) on conflict (id) do nothing;

create table if not exists aiagent.aiagent_user_settings (
  user_id text primary key,
  enabled boolean,
  daily_limit integer check (daily_limit is null or daily_limit between 0 and 10000),
  updated_at timestamptz not null default now()
);
alter table aiagent.aiagent_user_settings add column if not exists file_kinds text[];

create table if not exists aiagent.aiagent_usage (
  id bigint generated always as identity primary key,
  user_id text not null,
  action text not null,
  model text,
  calls integer not null default 0,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cache_read_tokens integer not null default 0,
  cache_write_tokens integer not null default 0,
  cost_usd numeric(12,6) not null default 0,
  tools text[] not null default '{}',
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists aiagent_usage_time_idx on aiagent.aiagent_usage (created_at);
create index if not exists aiagent_usage_user_idx on aiagent.aiagent_usage (user_id, created_at);

create table if not exists aiagent.aiagent_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_no bigint generated always as identity unique,
  reporter_id text not null,
  reporter_name text,
  title text not null check (char_length(title) between 3 and 200),
  description text not null check (char_length(description) between 3 and 4000),
  category text not null default 'loi' check (category in ('loi', 'yeu_cau', 'khac')),
  source text not null default 'user' check (source in ('ai', 'user')),
  context text check (context is null or char_length(context) <= 4000),
  page text check (page is null or char_length(page) <= 300),
  status text not null default 'moi' check (status in ('moi', 'dang_xu_ly', 'da_xu_ly', 'tu_choi')),
  admin_note text check (admin_note is null or char_length(admin_note) <= 2000),
  handled_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists aiagent_tickets_reporter_idx on aiagent.aiagent_tickets (reporter_id, created_at desc);
create index if not exists aiagent_tickets_status_idx on aiagent.aiagent_tickets (status, created_at desc);

