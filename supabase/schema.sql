create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  title text not null check (char_length(title) between 1 and 120),
  note text not null default '' check (char_length(note) <= 240),
  category text not null default 'Work' check (category in ('Work', 'Personal', 'Design')),
  priority text not null default 'Medium' check (priority in ('Low', 'Medium', 'High')),
  due_date date not null default current_date,
  completed boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.tasks enable row level security;

drop policy if exists "Users can read their own tasks" on public.tasks;
create policy "Users can read their own tasks"
  on public.tasks for select
  using (auth.uid() = user_id);

drop policy if exists "Users can create their own tasks" on public.tasks;
create policy "Users can create their own tasks"
  on public.tasks for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own tasks" on public.tasks;
create policy "Users can update their own tasks"
  on public.tasks for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own tasks" on public.tasks;
create policy "Users can delete their own tasks"
  on public.tasks for delete
  using (auth.uid() = user_id);

create index if not exists tasks_user_due_date_idx
  on public.tasks (user_id, due_date);

create table if not exists public.gate_study_data (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.gate_study_data enable row level security;

drop policy if exists "Users can read their own GATE study data"
  on public.gate_study_data;
create policy "Users can read their own GATE study data"
  on public.gate_study_data for select
  using (auth.uid() = user_id);

drop policy if exists "Users can create their own GATE study data"
  on public.gate_study_data;
create policy "Users can create their own GATE study data"
  on public.gate_study_data for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own GATE study data"
  on public.gate_study_data;
create policy "Users can update their own GATE study data"
  on public.gate_study_data for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
