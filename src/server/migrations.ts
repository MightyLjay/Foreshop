/** Applied in order, once each. Never edit one that has been released; add a new one. */
export const MIGRATIONS: { id: string; sql: string }[] = [
  {
    id: "001_start",
    sql: `
      create table users (
        id uuid primary key default gen_random_uuid(), email text not null unique, name text not null,
        password text not null, created_at timestamptz not null default now()
      );
      create table sessions (
        token text primary key, user_id uuid not null references users(id) on delete cascade,
        expires_at timestamptz not null, created_at timestamptz not null default now()
      );
      create index sessions_user on sessions(user_id);
      create table shops (
        id uuid primary key default gen_random_uuid(), name text not null, draft jsonb not null, business jsonb not null, style jsonb not null,
        price_belief jsonb, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
      );
      create table members (
        shop_id uuid not null references shops(id) on delete cascade, user_id uuid not null references users(id) on delete cascade,
        role text not null check (role in ('owner', 'viewer')), primary key (shop_id, user_id)
      );
      create index members_user on members(user_id);
      create table invites (
        token text primary key, shop_id uuid not null references shops(id) on delete cascade,
        role text not null check (role in ('owner', 'viewer')), expires_at timestamptz not null, used_at timestamptz
      );
      create table decisions (
        id uuid primary key default gen_random_uuid(), shop_id uuid not null references shops(id) on delete cascade,
        question text not null, changes jsonb not null, business jsonb not null, outcome jsonb not null, explanation jsonb not null,
        actual jsonb, created_by uuid references users(id) on delete set null, created_at timestamptz not null default now()
      );
      create index decisions_shop on decisions(shop_id, created_at desc);
      create table reports (
        token text primary key, decision_id uuid not null references decisions(id) on delete cascade,
        created_at timestamptz not null default now()
      );
      create unique index reports_decision on reports(decision_id);
      create table ai_cache (key text primary key, value jsonb not null, created_at timestamptz not null default now());
      create table usage (
        bucket text not null, day date not null, count integer not null default 0, primary key (bucket, day)
      );
    `,
  },
];
