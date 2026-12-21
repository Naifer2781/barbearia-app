-- =====================================================================
--  BARBEARIA APP — configuração completa da base de dados (Supabase)
--  Cola este ficheiro inteiro no SQL Editor do Supabase e clica em RUN.
--  É seguro executá-lo mais do que uma vez (é idempotente).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. TABELAS
-- ---------------------------------------------------------------------

create table if not exists public.configuracoes (
  chave text primary key,
  valor text not null
);

create table if not exists public.barbeiros (
  id            uuid primary key default gen_random_uuid(),
  nome          text not null,
  foto_url      text,
  comissao_pct  numeric(5,2) not null default 40 check (comissao_pct between 0 and 100),
  hora_abertura time not null default '09:00',
  hora_fecho    time not null default '19:00',
  dias_trabalho int[] not null default '{1,2,3,4,5,6}',   -- 1=Segunda ... 7=Domingo
  ativo         boolean not null default true,
  criado_em     timestamptz not null default now()
);

create table if not exists public.servicos (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null,
  descricao   text,
  preco       numeric(8,2) not null check (preco >= 0),
  duracao_min int not null default 30 check (duracao_min > 0),
  ativo       boolean not null default true,
  ordem       int not null default 0,
  criado_em   timestamptz not null default now()
);

-- Perfis ligados ao login (Supabase Auth). role: owner | barbeiro | pendente
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text,
  nome        text,
  telefone    text,
  role        text not null default 'pendente' check (role in ('owner','barbeiro','pendente')),
  barbeiro_id uuid references public.barbeiros(id) on delete set null,
  criado_em   timestamptz not null default now()
);

-- Tipo de conta: owner | barbeiro | pendente (equipa por associar) | cliente (clientes da app)
do $$
declare c text;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.profiles'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%role%'
  loop execute format('alter table public.profiles drop constraint %I', c); end loop;
  alter table public.profiles add constraint profiles_role_chk
    check (role in ('owner','barbeiro','pendente','cliente'));
end $$;

create table if not exists public.clientes (
  id              uuid primary key default gen_random_uuid(),
  nome            text not null,
  telefone        text unique,
  data_nascimento date,
  notas           text,
  criado_em       timestamptz not null default now()
);

create table if not exists public.marcacoes (
  id               uuid primary key default gen_random_uuid(),
  cliente_id       uuid references public.clientes(id) on delete set null,
  cliente_nome     text not null default 'Cliente sem marcação',
  cliente_telefone text,
  barbeiro_id      uuid not null references public.barbeiros(id) on delete cascade,
  servico_id       uuid references public.servicos(id) on delete set null,
  servico_nome     text,
  data             date not null,
  hora_inicio      time not null,
  duracao_min      int  not null,
  preco            numeric(8,2) not null,
  desconto_pct     numeric(5,2) not null default 0,
  comissao_pct     numeric(5,2) not null,
  comissao_valor   numeric(8,2) not null default 0,
  estado           text not null default 'marcado'
                   check (estado in ('marcado','concluido','faltou','cancelado')),
  encaixe          boolean not null default false,
  criado_em        timestamptz not null default now()
);
-- Quem cancelou a marcação: cliente | barbeiro | dono (preenchido automaticamente pelo trigger)
alter table public.marcacoes add column if not exists cancelado_por text;
do $$ begin
  alter table public.marcacoes add constraint marcacoes_cancelado_por_chk
    check (cancelado_por is null or cancelado_por in ('cliente','barbeiro','dono'));
exception when duplicate_object then null;
end $$;
-- Conta do cliente que fez a marcação (marcações feitas com login)
alter table public.marcacoes add column if not exists user_id uuid references auth.users(id) on delete set null;
create index if not exists marcacoes_user_idx on public.marcacoes (user_id);
-- Código de presença: 'pendente' (cliente com conta, ainda sem confirmar) | 'confirmada' | null (sem código, ex.: encaixes)
alter table public.marcacoes add column if not exists checkin text;
do $$ begin
  alter table public.marcacoes add constraint marcacoes_checkin_chk check (checkin is null or checkin in ('pendente','confirmada'));
exception when duplicate_object then null;
end $$;
-- Os códigos ficam numa tabela à parte, sem acesso direto (nem para a equipa): só as funções os leem
create table if not exists public.marcacoes_checkin (
  marcacao_id uuid primary key references public.marcacoes(id) on delete cascade,
  codigo      text not null,
  tentativas  int  not null default 0
);
-- Forma de pagamento (preenchida ao concluir o atendimento)
alter table public.marcacoes add column if not exists pagamento text;
do $$ begin
  alter table public.marcacoes add constraint marcacoes_pagamento_chk
    check (pagamento is null or pagamento in ('dinheiro','orange_money','mtn_money','outro'));
exception when duplicate_object then null;
end $$;

create index if not exists marcacoes_data_idx on public.marcacoes (data, barbeiro_id);
create index if not exists marcacoes_tel_idx  on public.marcacoes (cliente_telefone);

create table if not exists public.bloqueios (
  id          uuid primary key default gen_random_uuid(),
  barbeiro_id uuid references public.barbeiros(id) on delete cascade,  -- null = todas as cadeiras
  data        date not null,
  hora_inicio time not null default '00:00',
  hora_fim    time not null default '23:59',
  motivo      text,
  criado_em   timestamptz not null default now(),
  check (hora_fim > hora_inicio)
);

create table if not exists public.promocoes (
  id           uuid primary key default gen_random_uuid(),
  titulo       text not null,
  descricao    text,
  desconto_pct numeric(5,2) not null default 10 check (desconto_pct > 0 and desconto_pct <= 100),
  servico_id   uuid references public.servicos(id) on delete cascade, -- null = todos os serviços
  data_inicio  date,
  data_fim     date,
  ativa        boolean not null default true,
  criado_em    timestamptz not null default now()
);

create table if not exists public.despesas (
  id         uuid primary key default gen_random_uuid(),
  descricao  text not null,
  categoria  text not null default 'Outros',
  valor      numeric(10,2) not null check (valor >= 0),
  data       date not null default current_date,
  criado_em  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2. FUNÇÕES AUXILIARES
-- ---------------------------------------------------------------------

create or replace function public.is_owner()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'owner');
$$;

create or replace function public.meu_barbeiro_id()
returns uuid language sql stable security definer set search_path = public as $$
  select barbeiro_id from public.profiles where id = auth.uid() and role = 'barbeiro';
$$;

-- Normaliza telefones: só dígitos e sem 00 inicial. A app envia sempre o número
-- internacional completo (indicativo + número), ex.: 245955123456.
create or replace function public.norm_tel(t text)
returns text language sql immutable as $$
  select nullif(regexp_replace(regexp_replace(coalesce(t,''), '\D', '', 'g'), '^00', ''), '');
$$;

create or replace function public.mins(t time)
returns int language sql immutable as $$
  select (extract(hour from t) * 60 + extract(minute from t))::int;
$$;

-- Colunas novas (para bases já criadas com a versão anterior)
alter table public.profiles add column if not exists nome text;
alter table public.profiles add column if not exists telefone text;

-- Convites: o dono gera um código por barbeiro; quem criar conta com esse código
-- fica logo ligado ao barbeiro (sem passo manual). O código é de uso único.
create table if not exists public.convites (
  codigo      text primary key,
  barbeiro_id uuid not null unique references public.barbeiros(id) on delete cascade,
  criado_em   timestamptz not null default now()
);

-- Dispositivos da equipa que ativaram os avisos de nova marcação (notificações push)
create table if not exists public.push_subs (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null references auth.users(id) on delete cascade,
  endpoint  text not null unique,
  p256dh    text not null,
  auth      text not null,
  criado_em timestamptz not null default now()
);
alter table public.marcacoes add column if not exists aviso_enviado_em timestamptz;

-- Contas novas:
--  * quem se regista pela página da equipa (tipo "equipa"): o primeiro vira DONO; os seguintes ficam
--    "barbeiro" se trouxerem um código de convite válido, ou "pendente" até o dono os associar;
--  * qualquer outra conta (clientes: email ou Google) fica "cliente".
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_conv public.convites%rowtype;
  v_role text := 'cliente';
  v_tipo text := coalesce(new.raw_user_meta_data ->> 'tipo', '');
begin
  if v_tipo = 'equipa' then
    if not exists (select 1 from public.profiles where role = 'owner') then
      v_role := 'owner';
    else
      v_role := 'pendente';
      select * into v_conv from public.convites
       where codigo = upper(regexp_replace(coalesce(new.raw_user_meta_data ->> 'convite', ''), '\s', '', 'g'));
      if found then
        v_role := 'barbeiro';
        delete from public.convites where codigo = v_conv.codigo;
      end if;
    end if;
  end if;
  insert into public.profiles (id, email, nome, telefone, role, barbeiro_id)
  values (
    new.id, new.email,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'nome'), ''), nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
             nullif(trim(new.raw_user_meta_data ->> 'name'), '')),
    public.norm_tel(new.raw_user_meta_data ->> 'telefone'),
    v_role,
    case when v_role = 'barbeiro' then v_conv.barbeiro_id end
  )
  on conflict (id) do nothing;
  return new;
end $$;

-- Dono: gera (ou substitui) o código de convite de um barbeiro
create or replace function public.gerar_convite(p_barbeiro uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  c text;
  alfabeto constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  -- sem 0/O/1/I
  i int;
begin
  if not public.is_owner() then raise exception 'Apenas o dono pode gerar convites.'; end if;
  if not exists (select 1 from public.barbeiros where id = p_barbeiro) then raise exception 'Barbeiro não encontrado.'; end if;
  loop
    c := '';
    for i in 1..6 loop c := c || substr(alfabeto, 1 + floor(random() * 32)::int, 1); end loop;
    exit when not exists (select 1 from public.convites where codigo = c);
  end loop;
  delete from public.convites where barbeiro_id = p_barbeiro;
  insert into public.convites (codigo, barbeiro_id) values (c, p_barbeiro);
  return c;
end $$;

-- Público: confirma um código e devolve o nome do barbeiro (null se inválido/usado)
create or replace function public.validar_convite(p_codigo text)
returns text language sql stable security definer set search_path = public as $$
  select b.nome from public.convites c join public.barbeiros b on b.id = c.barbeiro_id
   where c.codigo = upper(regexp_replace(coalesce(p_codigo, ''), '\s', '', 'g'));
$$;
grant execute on function public.validar_convite(text) to anon, authenticated;
grant execute on function public.gerar_convite(uuid) to authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Utilizadores que já existam antes de correr este script
insert into public.profiles (id, email, role)
select u.id, u.email, 'pendente' from auth.users u
on conflict (id) do nothing;

-- Preenche nome/telefone a partir dos metadados do Auth (user_metadata)
update public.profiles p
   set nome     = coalesce(p.nome,     nullif(trim(u.raw_user_meta_data ->> 'nome'), '')),
       telefone = coalesce(p.telefone, nullif(trim(u.raw_user_meta_data ->> 'telefone'), ''))
  from auth.users u
 where u.id = p.id;

update public.profiles set role = 'owner'
where id = (select u.id from auth.users u order by u.created_at limit 1)
  and not exists (select 1 from public.profiles where role = 'owner');

-- ---------------------------------------------------------------------
-- 3. TRIGGER DAS MARCAÇÕES (preenche preço/duração/comissão, cria cliente)
-- ---------------------------------------------------------------------

create or replace function public.marcacoes_before()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  s public.servicos%rowtype;
  b public.barbeiros%rowtype;
  cid uuid;
begin
  if tg_op = 'INSERT' then
    select * into s from public.servicos where id = new.servico_id;
    if found then
      new.servico_nome := coalesce(new.servico_nome, s.nome);
      new.duracao_min  := coalesce(new.duracao_min, s.duracao_min);
      new.preco        := coalesce(new.preco, s.preco);
    end if;
    new.duracao_min := coalesce(new.duracao_min, 30);
    new.preco       := coalesce(new.preco, 0);

    select * into b from public.barbeiros where id = new.barbeiro_id;
    new.comissao_pct := coalesce(new.comissao_pct, b.comissao_pct, 0);

    -- conta do cliente e código de presença só podem vir da função criar_marcacao (nunca da API direta)
    if coalesce(current_setting('app.criar', true), '') <> 'on' then
      new.user_id := null;
      new.checkin := null;
    else
      new.checkin := case when new.user_id is not null then 'pendente' else null end;
    end if;

    new.cliente_telefone := public.norm_tel(new.cliente_telefone);
    if new.cliente_id is null and new.cliente_telefone is not null then
      insert into public.clientes (nome, telefone)
      values (new.cliente_nome, new.cliente_telefone)
      on conflict (telefone) do update set nome = public.clientes.nome
      returning id into cid;
      new.cliente_id := cid;
    end if;
  elsif tg_op = 'UPDATE' and auth.uid() is not null and not public.is_owner()
        and coalesce(current_setting('app.remarcar', true), '') <> 'on' then
    -- barbeiros só podem alterar o estado (concluído / faltou / ...)
    new.preco          := old.preco;
    new.desconto_pct   := old.desconto_pct;
    new.comissao_pct   := old.comissao_pct;
    new.barbeiro_id    := old.barbeiro_id;
    new.servico_id     := old.servico_id;
    new.data           := old.data;
    new.hora_inicio    := old.hora_inicio;
    new.cliente_id     := old.cliente_id;
  end if;

  -- A confirmação de presença só muda pela função confirmar_presenca
  if tg_op = 'UPDATE' and coalesce(current_setting('app.checkin', true), '') <> 'on' then
    new.checkin := old.checkin;
    new.user_id := old.user_id;
  end if;

  -- Regista QUEM cancelou (não pode ser forjado pelo cliente da API):
  --  cliente  = função cancelar_marcacao (página pública)
  --  dono     = utilizador com papel owner
  --  barbeiro = qualquer outro utilizador autenticado
  if tg_op = 'UPDATE' and new.estado = 'cancelado' and old.estado <> 'cancelado' then
    new.cancelado_por := coalesce(
      nullif(current_setting('app.cancelado_por', true), ''),
      case when auth.uid() is null then null
           when public.is_owner() then 'dono'
           else 'barbeiro' end);
  elsif tg_op = 'UPDATE' and new.estado = 'cancelado' then
    new.cancelado_por := old.cancelado_por;
  elsif new.estado <> 'cancelado' then
    new.cancelado_por := null;
  end if;

  new.comissao_valor := case when new.estado = 'concluido'
                             then round(new.preco * new.comissao_pct / 100, 0) else 0 end;
  -- a forma de pagamento só existe em atendimentos concluídos
  if new.estado <> 'concluido' then new.pagamento := null; end if;
  return new;
end $$;

drop trigger if exists trg_marcacoes_before on public.marcacoes;
create trigger trg_marcacoes_before
  before insert or update on public.marcacoes
  for each row execute function public.marcacoes_before();

-- ---------------------------------------------------------------------
-- 4. FUNÇÕES PÚBLICAS (usadas pela App do Cliente, sem login)
-- ---------------------------------------------------------------------

-- Horários ocupados de um barbeiro num dia (marcações + bloqueios)
create or replace function public.horarios_ocupados(p_barbeiro uuid, p_data date)
returns table (hora_inicio time, duracao_min int)
language sql stable security definer set search_path = public as $$
  select m.hora_inicio, m.duracao_min
  from public.marcacoes m
  where m.barbeiro_id = p_barbeiro and m.data = p_data and m.estado in ('marcado','concluido')
  union all
  select k.hora_inicio, (public.mins(k.hora_fim) - public.mins(k.hora_inicio))
  from public.bloqueios k
  where (k.barbeiro_id is null or k.barbeiro_id = p_barbeiro) and k.data = p_data;
$$;

-- Cria uma marcação (valida tudo no servidor, evita marcações duplicadas)
create or replace function public.criar_marcacao(
  p_servico uuid, p_barbeiro uuid, p_data date, p_hora time,
  p_nome text, p_telefone text, p_nascimento date default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  s public.servicos%rowtype;
  b public.barbeiros%rowtype;
  tel text := public.norm_tel(p_telefone);
  hoje date := (now() at time zone 'Europe/Lisbon')::date;
  agora time := (now() at time zone 'Europe/Lisbon')::time;
  disc numeric := 0;
  ini int := public.mins(p_hora);
  novo uuid;
begin
  if auth.uid() is null then
    raise exception 'Inicie sessão para marcar.';
  end if;
  if p_nome is null or length(trim(p_nome)) < 2 then
    raise exception 'Indique o seu nome.';
  end if;
  if tel is null or length(tel) < 9 then
    raise exception 'Indique um número de WhatsApp válido.';
  end if;

  select * into s from public.servicos where id = p_servico and ativo;
  if not found then raise exception 'Serviço indisponível.'; end if;
  select * into b from public.barbeiros where id = p_barbeiro and ativo;
  if not found then raise exception 'Barbeiro indisponível.'; end if;

  if p_data < hoje or (p_data = hoje and p_hora <= agora) then
    raise exception 'Esse horário já passou.';
  end if;
  if not (extract(isodow from p_data)::int = any (b.dias_trabalho)) then
    raise exception 'O barbeiro não trabalha nesse dia.';
  end if;
  if ini < public.mins(b.hora_abertura) or ini + s.duracao_min > public.mins(b.hora_fecho) then
    raise exception 'Horário fora do período de funcionamento.';
  end if;

  if (select count(*) from public.marcacoes
      where cliente_telefone = tel and estado = 'marcado'
        and (data > hoje or (data = hoje and hora_inicio > agora))) >= 5 then
    raise exception 'Já tem demasiadas marcações ativas. Cancele alguma primeiro.';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_barbeiro::text || p_data::text));

  if exists (
    select 1 from public.horarios_ocupados(p_barbeiro, p_data) o
    where public.mins(o.hora_inicio) < ini + s.duracao_min
      and ini < public.mins(o.hora_inicio) + o.duracao_min
  ) then
    raise exception 'Esse horário acabou de ser ocupado. Escolha outro.';
  end if;

  select coalesce(max(desconto_pct), 0) into disc
  from public.promocoes
  where ativa
    and (data_inicio is null or p_data >= data_inicio)
    and (data_fim is null or p_data <= data_fim)
    and (servico_id is null or servico_id = p_servico);

  perform set_config('app.criar', 'on', true);   -- só dentro desta função (ver trigger)
  insert into public.marcacoes
    (cliente_nome, cliente_telefone, barbeiro_id, servico_id, data, hora_inicio,
     duracao_min, preco, desconto_pct, user_id)
  values
    (trim(p_nome), tel, p_barbeiro, p_servico, p_data, p_hora,
     s.duracao_min, round(s.preco * (1 - disc / 100), 0), disc, auth.uid())
  returning id into novo;
  perform set_config('app.criar', '', true);

  insert into public.marcacoes_checkin (marcacao_id, codigo)
  values (novo, lpad((floor(random() * 10000))::int::text, 4, '0'));

  update public.clientes
     set data_nascimento = coalesce(p_nascimento, data_nascimento)
   where telefone = tel;

  return novo;
end $$;

-- Funções antigas (identificavam o cliente só pelo WhatsApp) — substituídas pelas versões com conta
drop function if exists public.minhas_marcacoes(text);
drop function if exists public.minhas_marcacoes();
drop function if exists public.cancelar_marcacao(uuid, text);
drop function if exists public.remarcar_marcacao(uuid, text, date, time);
drop function if exists public.cartao_fidelidade(text);

-- Marcações da conta com sessão iniciada
create or replace function public.minhas_marcacoes()
returns table (
  id uuid, data date, hora_inicio time, duracao_min int, estado text,
  preco numeric, servico_nome text, barbeiro_nome text, barbeiro_id uuid, checkin text, codigo text
)
language sql stable security definer set search_path = public as $$
  select m.id, m.data, m.hora_inicio, m.duracao_min, m.estado, m.preco,
         coalesce(m.servico_nome, 'Serviço'), b.nome, m.barbeiro_id, m.checkin,
         -- o código só aparece no próprio dia da marcação
         case when m.estado = 'marcado' and m.checkin = 'pendente' and m.data = (now() at time zone 'Europe/Lisbon')::date
              then c.codigo end
  from public.marcacoes m
  join public.barbeiros b on b.id = m.barbeiro_id
  left join public.marcacoes_checkin c on c.marcacao_id = m.id
  where m.user_id = auth.uid()
    and m.data >= (now() at time zone 'Europe/Lisbon')::date - 60
  order by m.data desc, m.hora_inicio desc
  limit 50;
$$;

-- Cancelamento pelo próprio cliente
create or replace function public.cancelar_marcacao(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  hoje date := (now() at time zone 'Europe/Lisbon')::date;
  agora time := (now() at time zone 'Europe/Lisbon')::time;
begin
  perform set_config('app.cancelado_por', 'cliente', true);
  update public.marcacoes
     set estado = 'cancelado'
   where id = p_id
     and user_id = auth.uid()
     and estado = 'marcado'
     and (data > hoje or (data = hoje and hora_inicio > agora));
  if not found then
    raise exception 'Não foi possível cancelar esta marcação.';
  end if;
end $$;

-- Remarcação pelo próprio cliente: muda data/hora, mantém barbeiro, serviço e preço
create or replace function public.remarcar_marcacao(p_id uuid, p_data date, p_hora time)
returns void language plpgsql security definer set search_path = public as $$
declare
  m public.marcacoes%rowtype;
  b public.barbeiros%rowtype;
  hoje date := (now() at time zone 'Europe/Lisbon')::date;
  agora time := (now() at time zone 'Europe/Lisbon')::time;
  ini int := public.mins(p_hora);
begin
  select * into m from public.marcacoes
   where id = p_id and user_id = auth.uid() and estado = 'marcado'
     and (data > hoje or (data = hoje and hora_inicio > agora));
  if not found then raise exception 'Não foi possível remarcar esta marcação.'; end if;

  select * into b from public.barbeiros where id = m.barbeiro_id and ativo;
  if not found then raise exception 'Barbeiro indisponível.'; end if;

  if p_data = m.data and p_hora = m.hora_inicio then raise exception 'Escolha um horário diferente do atual.'; end if;
  if p_data < hoje or (p_data = hoje and p_hora <= agora) then raise exception 'Esse horário já passou.'; end if;
  if not (extract(isodow from p_data)::int = any (b.dias_trabalho)) then raise exception 'O barbeiro não trabalha nesse dia.'; end if;
  if ini < public.mins(b.hora_abertura) or ini + m.duracao_min > public.mins(b.hora_fecho) then
    raise exception 'Horário fora do período de funcionamento.';
  end if;

  perform pg_advisory_xact_lock(hashtext(m.barbeiro_id::text || p_data::text));

  if exists (
       select 1 from public.marcacoes x
        where x.barbeiro_id = m.barbeiro_id and x.data = p_data and x.id <> m.id
          and x.estado in ('marcado','concluido')
          and public.mins(x.hora_inicio) < ini + m.duracao_min and ini < public.mins(x.hora_inicio) + x.duracao_min)
     or exists (
       select 1 from public.bloqueios k
        where (k.barbeiro_id is null or k.barbeiro_id = m.barbeiro_id) and k.data = p_data
          and public.mins(k.hora_inicio) < ini + m.duracao_min and ini < public.mins(k.hora_fim))
  then
    raise exception 'Esse horário acabou de ser ocupado. Escolha outro.';
  end if;

  perform set_config('app.remarcar', 'on', true);   -- só dentro desta função: deixa o trigger aceitar a nova data/hora
  update public.marcacoes set data = p_data, hora_inicio = p_hora where id = m.id;
  perform set_config('app.remarcar', '', true);
end $$;

-- O cliente atualiza o seu próprio nome e WhatsApp (nunca o tipo de conta)
create or replace function public.atualizar_perfil(p_nome text, p_telefone text)
returns void language plpgsql security definer set search_path = public as $$
declare tel text := public.norm_tel(p_telefone);
begin
  if auth.uid() is null then raise exception 'Inicie sessão.'; end if;
  if p_nome is null or length(trim(p_nome)) < 2 then raise exception 'Indique o seu nome.'; end if;
  if tel is null or length(tel) < 9 then raise exception 'Indique um número de WhatsApp válido.'; end if;
  update public.profiles set nome = trim(p_nome), telefone = tel where id = auth.uid();
end $$;

-- Barbeiro/dono confirma a presença com o código que o cliente lhe diz (uso único; 5 tentativas)
create or replace function public.confirmar_presenca(p_id uuid, p_codigo text)
returns json language plpgsql security definer set search_path = public as $$
declare
  m public.marcacoes%rowtype;
  c public.marcacoes_checkin%rowtype;
  hoje date := (now() at time zone 'Europe/Lisbon')::date;
begin
  select * into m from public.marcacoes where id = p_id;
  if not found then raise exception 'Marcação não encontrada.'; end if;
  if not (public.is_owner() or m.barbeiro_id = public.meu_barbeiro_id()) then raise exception 'Sem permissão.'; end if;
  if m.checkin is distinct from 'pendente' then raise exception 'Esta marcação não tem código por confirmar.'; end if;
  if m.data > hoje then raise exception 'O código só pode ser confirmado no dia da marcação.'; end if;

  select * into c from public.marcacoes_checkin where marcacao_id = p_id for update;
  if not found then raise exception 'Esta marcação não tem código por confirmar.'; end if;
  if c.tentativas >= 5 then
    return json_build_object('ok', false, 'restantes', 0);
  end if;
  if regexp_replace(coalesce(p_codigo, ''), '\D', '', 'g') <> c.codigo then
    update public.marcacoes_checkin set tentativas = tentativas + 1 where marcacao_id = p_id;
    return json_build_object('ok', false, 'restantes', 4 - c.tentativas);
  end if;

  perform set_config('app.checkin', 'on', true);
  update public.marcacoes set checkin = 'confirmada' where id = p_id;
  perform set_config('app.checkin', '', true);
  delete from public.marcacoes_checkin where marcacao_id = p_id;   -- o código deixa de valer
  return json_build_object('ok', true);
end $$;

-- Avisos de nova marcação: devolve (uma única vez, nos 10 min seguintes à marcação) o texto do aviso
-- e os dispositivos do dono e do barbeiro dessa marcação. É chamada pelo servidor da app (/api/notificar).
create or replace function public.avisos_da_marcacao(p_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare
  m public.marcacoes%rowtype;
  b text;
  subs json;
begin
  select * into m from public.marcacoes
   where id = p_id and aviso_enviado_em is null and encaixe = false and estado = 'marcado'
     and criado_em > now() - interval '10 minutes';
  if not found then return null; end if;
  update public.marcacoes set aviso_enviado_em = now() where id = m.id;
  select nome into b from public.barbeiros where id = m.barbeiro_id;
  select coalesce(json_agg(json_build_object('endpoint', ps.endpoint, 'p256dh', ps.p256dh, 'auth', ps.auth)), '[]'::json)
    into subs
    from public.push_subs ps
    join public.profiles pr on pr.id = ps.user_id
   where pr.role = 'owner' or (pr.role = 'barbeiro' and pr.barbeiro_id = m.barbeiro_id);
  return json_build_object(
    'titulo', 'Nova marcação',
    'corpo', m.cliente_nome || ' · ' || coalesce(m.servico_nome, 'Serviço') || ' · '
             || to_char(m.data, 'DD/MM') || ' às ' || to_char(m.hora_inicio, 'HH24:MI') || ' · ' || coalesce(b, ''),
    'subs', subs);
end $$;
grant execute on function public.avisos_da_marcacao(uuid) to anon, authenticated;

-- Cartão de fidelidade digital da conta com sessão iniciada: conta os cortes concluídos feitos com a conta
-- e os registados pela barbearia para o mesmo WhatsApp que ainda não estavam ligados a nenhuma conta.
create or replace function public.cartao_fidelidade()
returns json language plpgsql stable security definer set search_path = public as $$
declare
  p public.profiles%rowtype;
  meta int := coalesce((select valor::int from public.configuracoes where chave = 'cortes_brinde'), 10);
  n int;
begin
  select * into p from public.profiles where id = auth.uid();
  if not found then raise exception 'Inicie sessão.'; end if;
  -- Desde a data de início do código de presença, só contam os cortes com presença confirmada;
  -- os cortes anteriores continuam a contar (para ninguém perder carimbos).
  select count(*) into n from public.marcacoes
   where estado = 'concluido'
     and (user_id = p.id or (user_id is null and p.telefone is not null and cliente_telefone = p.telefone))
     and (checkin = 'confirmada'
          or data < coalesce((select valor::date from public.configuracoes where chave = 'checkin_inicio'), current_date));
  return json_build_object(
    'nome', p.nome, 'cortes', n, 'meta', meta,
    'progresso', n % meta, 'gratis', n / meta
  );
end $$;

grant execute on function public.horarios_ocupados(uuid, date) to anon, authenticated;
-- Funções da conta do cliente: só com sessão iniciada (o "public" também tem de perder o acesso, senão o anon herda-o)
revoke execute on function public.criar_marcacao(uuid, uuid, date, time, text, text, date) from public, anon;
revoke execute on function public.minhas_marcacoes() from public, anon;
revoke execute on function public.confirmar_presenca(uuid, text) from public, anon;
grant execute on function public.confirmar_presenca(uuid, text) to authenticated;
revoke execute on function public.cancelar_marcacao(uuid) from public, anon;
revoke execute on function public.remarcar_marcacao(uuid, date, time) from public, anon;
revoke execute on function public.atualizar_perfil(text, text) from public, anon;
revoke execute on function public.cartao_fidelidade() from public, anon;
grant execute on function public.criar_marcacao(uuid, uuid, date, time, text, text, date) to authenticated;
grant execute on function public.minhas_marcacoes() to authenticated;
grant execute on function public.cancelar_marcacao(uuid) to authenticated;
grant execute on function public.remarcar_marcacao(uuid, date, time) to authenticated;
grant execute on function public.atualizar_perfil(text, text) to authenticated;
grant execute on function public.cartao_fidelidade() to authenticated;

-- Vista pública dos barbeiros (sem comissões)
create or replace view public.barbeiros_publico as
  select id, nome, foto_url, hora_abertura, hora_fecho, dias_trabalho
  from public.barbeiros where ativo;

-- ---------------------------------------------------------------------
-- 5. SEGURANÇA (Row Level Security)
-- ---------------------------------------------------------------------

alter table public.configuracoes enable row level security;
alter table public.barbeiros     enable row level security;
alter table public.servicos      enable row level security;
alter table public.profiles      enable row level security;
alter table public.clientes      enable row level security;
alter table public.marcacoes     enable row level security;
alter table public.bloqueios     enable row level security;
alter table public.promocoes     enable row level security;
alter table public.despesas      enable row level security;
alter table public.convites      enable row level security;
alter table public.push_subs     enable row level security;
alter table public.marcacoes_checkin enable row level security;   -- sem políticas: ninguém lê diretamente

-- Remove políticas antigas (para poder re-executar)
do $$
declare r record;
begin
  for r in select policyname, tablename from pg_policies where schemaname = 'public'
           and tablename in ('configuracoes','barbeiros','servicos','profiles','clientes',
                             'marcacoes','bloqueios','promocoes','despesas','convites','push_subs')
  loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- Configurações: todos leem, só o dono altera
create policy cfg_select on public.configuracoes for select using (true);
create policy cfg_owner  on public.configuracoes for all using (public.is_owner()) with check (public.is_owner());

-- Serviços: público lê os ativos, dono gere
create policy serv_select on public.servicos for select using (ativo or public.is_owner());
create policy serv_owner  on public.servicos for all using (public.is_owner()) with check (public.is_owner());

-- Barbeiros (tabela completa): dono vê todos, barbeiro vê o seu
create policy barb_select on public.barbeiros for select
  using (public.is_owner() or id = public.meu_barbeiro_id());
create policy barb_owner  on public.barbeiros for all using (public.is_owner()) with check (public.is_owner());

-- Perfis: cada um vê o seu, o dono vê e altera todos
create policy prof_select on public.profiles for select using (id = auth.uid() or public.is_owner());
create policy prof_owner  on public.profiles for update using (public.is_owner()) with check (public.is_owner());
create policy prof_delete on public.profiles for delete using (public.is_owner());

-- Clientes: só o dono
create policy cli_owner on public.clientes for all using (public.is_owner()) with check (public.is_owner());

-- Marcações: dono tudo; barbeiro só as suas
create policy marc_owner on public.marcacoes for all using (public.is_owner()) with check (public.is_owner());
create policy marc_barb_select on public.marcacoes for select using (barbeiro_id = public.meu_barbeiro_id());
create policy marc_barb_insert on public.marcacoes for insert with check (barbeiro_id = public.meu_barbeiro_id());
create policy marc_barb_update on public.marcacoes for update
  using (barbeiro_id = public.meu_barbeiro_id()) with check (barbeiro_id = public.meu_barbeiro_id());

-- Bloqueios: dono gere; barbeiros veem os seus e os gerais
create policy bloq_owner  on public.bloqueios for all using (public.is_owner()) with check (public.is_owner());
create policy bloq_barb   on public.bloqueios for select
  using (barbeiro_id is null or barbeiro_id = public.meu_barbeiro_id());

-- Promoções: público vê as ativas, dono gere
create policy promo_select on public.promocoes for select
  using (public.is_owner() or (ativa
         and (data_fim is null or data_fim >= (now() at time zone 'Europe/Lisbon')::date)));
create policy promo_owner  on public.promocoes for all using (public.is_owner()) with check (public.is_owner());

-- Despesas: só o dono
create policy desp_owner on public.despesas for all using (public.is_owner()) with check (public.is_owner());

-- Convites: só o dono vê e gere (o público só usa validar_convite)
create policy conv_owner on public.convites for all using (public.is_owner()) with check (public.is_owner());

-- Dispositivos de avisos: cada utilizador gere só os seus
create policy push_own on public.push_subs for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Permissões de tabela
revoke all on public.marcacoes, public.clientes, public.bloqueios, public.despesas,
              public.profiles, public.barbeiros, public.convites, public.push_subs, public.marcacoes_checkin from anon;
grant select on public.servicos, public.promocoes, public.configuracoes to anon;
grant select on public.barbeiros_publico to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on public.marcacoes_checkin from authenticated;   -- códigos: só pelas funções

-- ---------------------------------------------------------------------
-- 6. TEMPO REAL
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['servicos','barbeiros','marcacoes','bloqueios','promocoes',
                           'clientes','despesas','profiles','configuracoes']
  loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 7. DADOS INICIAIS DE EXEMPLO
-- ---------------------------------------------------------------------

insert into public.configuracoes (chave, valor) values
  ('nome_barbearia', 'Barbearia Premium'),
  ('morada',         'Rua Exemplo 123, Lisboa'),
  ('whatsapp',       '351912345678'),
  ('cortes_brinde',  '10'),
  ('ddi_padrao',     '245')
on conflict (chave) do nothing;

-- Data de início do código de presença (só a partir daqui os carimbos exigem presença confirmada)
insert into public.configuracoes (chave, valor) values ('checkin_inicio', current_date::text)
on conflict (chave) do nothing;

-- Marcações futuras já feitas com conta passam a ter código de presença
do $$ begin
  perform set_config('app.checkin', 'on', true);
  update public.marcacoes set checkin = 'pendente'
   where user_id is not null and estado = 'marcado' and checkin is null and data >= current_date;
  perform set_config('app.checkin', '', true);
  insert into public.marcacoes_checkin (marcacao_id, codigo)
  select id, lpad((floor(random() * 10000))::int::text, 4, '0') from public.marcacoes where checkin = 'pendente'
  on conflict (marcacao_id) do nothing;
end $$;

insert into public.servicos (nome, descricao, preco, duracao_min, ordem)
select * from (values
  ('Corte Clássico',  'Corte à tesoura ou máquina com acabamento a navalha', 3000, 30, 1),
  ('Degradê',         'Fade moderno com transição suave e finalização',       3500, 45, 2),
  ('Barba',           'Aparar e desenhar barba com toalha quente',            2000, 30, 3),
  ('Corte + Barba',   'O combo completo: cabelo e barba',                     5000, 60, 4),
  ('Corte Infantil',  'Até aos 10 anos',                                      2000, 30, 5),
  ('Sobrancelha',     'Limpeza e desenho a navalha',                           1000, 15, 6)
) as v(nome, descricao, preco, duracao_min, ordem)
where not exists (select 1 from public.servicos);

-- Migração: se os serviços de exemplo ainda tiverem os preços antigos (em euros), passam a FCFA.
update public.servicos set preco = case nome
    when 'Corte Clássico' then 3000 when 'Degradê' then 3500 when 'Barba' then 2000
    when 'Corte + Barba' then 5000 when 'Corte Infantil' then 2000 when 'Sobrancelha' then 1000 end
 where (nome, preco) in (('Corte Clássico',15.00),('Degradê',17.00),('Barba',10.00),
                         ('Corte + Barba',25.00),('Corte Infantil',10.00),('Sobrancelha',5.00));

insert into public.barbeiros (nome, comissao_pct, hora_abertura, hora_fecho, dias_trabalho)
select * from (values
  ('Miguel Santos', 40.00, '09:00'::time, '19:00'::time, '{1,2,3,4,5,6}'::int[]),
  ('Rui Ferreira',  45.00, '10:00'::time, '20:00'::time, '{2,3,4,5,6}'::int[])
) as v(nome, comissao_pct, hora_abertura, hora_fecho, dias_trabalho)
where not exists (select 1 from public.barbeiros);

insert into public.promocoes (titulo, descricao, desconto_pct, data_inicio, data_fim)
select 'Semana de Boas-Vindas', '15% de desconto em todos os serviços para novos clientes', 15,
       current_date, current_date + 30
where not exists (select 1 from public.promocoes);

-- =====================================================================
--  PRÓXIMOS PASSOS
--  1) Abre a app em /entrar e CRIA CONTA com o teu email: o primeiro
--     registo torna-se automaticamente o DONO. (Se o Supabase pedir
--     confirmação de email, confirma-o; ou desativa em
--     Authentication > Providers > Email > "Confirm email".)
--  2) Cada barbeiro cria a sua conta em /entrar. No Painel do Dono >
--     Equipa associas a conta ao barbeiro correspondente.
-- =====================================================================
