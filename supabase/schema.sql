-- =====================================================================
--  Convivência de Jovens 2027 — banco de dados (Supabase / PostgreSQL)
--  Como usar: Supabase > SQL Editor > New query > cole tudo > Run
--  Pode rodar de novo sem problema (o script é idempotente).
-- =====================================================================

-- 1) Inscrições -------------------------------------------------------
create table if not exists public.inscricoes (
  id            text primary key,
  nome          text not null check (char_length(nome) between 3 and 120),
  nascimento    date,
  cpf           text default '',
  telefone      text default '',
  obs           text default '',
  forma         text not null default 'avista' check (forma in ('avista','parcelado')),
  parcelas      jsonb not null default '[]'::jsonb,
  origem        text not null default 'admin' check (origem in ('admin','online','migrado')),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- 2) Configuração do evento (uma linha só) ----------------------------
create table if not exists public.config (
  id    int primary key default 1 check (id = 1),
  dados jsonb not null default '{}'::jsonb
);
insert into public.config (id, dados) values (1, jsonb_build_object(
  'nome', 'Convivência de Jovens 2027',
  'data', '2027-01-29',
  'dataFim', '2027-01-31',
  'local', 'Chácara Villas',
  'valor', 250,
  'entradaMin', 50,
  'responsavel', 'Ingrid',
  'whatsapp', '(85) 99978-8391',
  'inscricoesAbertas', true
)) on conflict (id) do nothing;

-- 3) Quem pode administrar (e-mails da organização) -------------------
create table if not exists public.organizadores (
  email text primary key
);
-- >>> TROQUE pelos e-mails reais da organização e rode esta linha:
-- insert into public.organizadores (email) values ('seuemail@gmail.com'), ('ingrid@gmail.com');

create or replace function public.sou_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.organizadores
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;
grant execute on function public.sou_admin() to anon, authenticated;

-- 4) Segurança (RLS) --------------------------------------------------
alter table public.inscricoes    enable row level security;
alter table public.config        enable row level security;
alter table public.organizadores enable row level security;

drop policy if exists "publico pode se inscrever" on public.inscricoes;
drop policy if exists "organizacao le"            on public.inscricoes;
drop policy if exists "organizacao grava"         on public.inscricoes;
drop policy if exists "organizacao altera"        on public.inscricoes;
drop policy if exists "organizacao exclui"        on public.inscricoes;
drop policy if exists "todos leem config"         on public.config;
drop policy if exists "organizacao altera config" on public.config;
drop policy if exists "organizacao insere config" on public.config;
drop policy if exists "organizacao ve organizadores" on public.organizadores;

-- O link público só consegue CRIAR inscrição (não lê, não altera, não apaga)
-- e não consegue marcar parcela como paga.
create policy "publico pode se inscrever" on public.inscricoes
  for insert to anon, authenticated
  with check (
    origem = 'online'
    and jsonb_typeof(parcelas) = 'array'
    and jsonb_array_length(parcelas) between 1 and 4
    and not (parcelas @> '[{"pago": true}]'::jsonb)
    and coalesce((select (dados ->> 'inscricoesAbertas')::boolean from public.config where id = 1), true)
  );

-- A organização (e-mails da tabela organizadores) faz tudo
create policy "organizacao le"     on public.inscricoes for select to authenticated using (public.sou_admin());
create policy "organizacao grava"  on public.inscricoes for insert to authenticated with check (public.sou_admin());
create policy "organizacao altera" on public.inscricoes for update to authenticated using (public.sou_admin()) with check (public.sou_admin());
create policy "organizacao exclui" on public.inscricoes for delete to authenticated using (public.sou_admin());

-- Configuração: todos leem (o formulário público precisa do valor e das datas)
create policy "todos leem config"         on public.config for select to anon, authenticated using (true);
create policy "organizacao altera config" on public.config for update to authenticated using (public.sou_admin()) with check (public.sou_admin());
create policy "organizacao insere config" on public.config for insert to authenticated with check (public.sou_admin());

create policy "organizacao ve organizadores" on public.organizadores for select to authenticated using (public.sou_admin());

-- 5) Atualiza "atualizado_em" sozinho ---------------------------------
create or replace function public.tocar_atualizado_em()
returns trigger language plpgsql as $$
begin new.atualizado_em := now(); return new; end; $$;

drop trigger if exists trg_inscricoes_atualizado on public.inscricoes;
create trigger trg_inscricoes_atualizado before update on public.inscricoes
  for each row execute function public.tocar_atualizado_em();

-- 6) Tempo real (lista atualiza sozinha em todos os aparelhos) ---------
do $$ begin
  begin alter publication supabase_realtime add table public.inscricoes; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.config;     exception when duplicate_object then null; end;
end $$;
