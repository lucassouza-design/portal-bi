-- Carregadores elétricos da empresa: cadastro e reservas por horário (Portal BI > Gestão > Carregadores).
-- Acesso só pela Edge Function gestao-api (service_role); RLS ligado e sem policies.
-- pessoa_id = odoo_hr_employee.id (cadastro de pessoas do portal).

insert into public.rh_areas (key, label, ordem) values
  ('gestao_carregadores', 'Gestão · Carregadores elétricos', 16)
on conflict (key) do nothing;
-- Fase de teste: só Lucas (1) e Vânia (31)
insert into public.usuario_areas (usuario_id, area_key)
select u, 'gestao_carregadores' from (values (1),(31)) x(u)
on conflict do nothing;

create table if not exists public.gestao_carregadores (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  local text,
  potencia_kw numeric(6,1),
  corrente text not null default 'ac' check (corrente in ('ac','dc')),
  conector text,
  manutencao_ate date,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
alter table public.gestao_carregadores enable row level security;
comment on table public.gestao_carregadores is 'Carregadores de carro elétrico da empresa (wallbox etc.), cadastrados na tela Gestão > Carregadores. Acesso só pela Edge Function gestao-api (service_role); RLS sem policies.';
comment on column public.gestao_carregadores.nome is 'Nome do carregador (único).';
comment on column public.gestao_carregadores.local is 'Onde fica (unidade, vaga).';
comment on column public.gestao_carregadores.potencia_kw is 'Potência em kW.';
comment on column public.gestao_carregadores.corrente is 'ac ou dc.';
comment on column public.gestao_carregadores.conector is 'Tipo de conector (ex.: Tipo 2).';
comment on column public.gestao_carregadores.manutencao_ate is 'Se preenchida e ainda não passou, o carregador aparece em manutenção e não aceita reserva.';
comment on column public.gestao_carregadores.ativo is 'false tira o carregador das telas sem apagar o histórico.';
comment on column public.gestao_carregadores.criado_em is 'Quando foi cadastrado.';

create table if not exists public.gestao_carregador_reservas (
  id uuid primary key default gen_random_uuid(),
  carregador_id uuid not null references public.gestao_carregadores(id),
  pessoa_id integer not null,
  veiculo_id uuid references public.gestao_veiculos(id),
  inicio timestamptz not null,
  fim timestamptz not null,
  cancelada boolean not null default false,
  criado_por text,
  criado_em timestamptz not null default now(),
  check (fim > inicio)
);
create index if not exists gestao_carregador_reservas_idx on public.gestao_carregador_reservas (carregador_id, inicio) where not cancelada;
alter table public.gestao_carregador_reservas enable row level security;
comment on table public.gestao_carregador_reservas is 'Reservas de horário nos carregadores. A gestao-api bloqueia sobreposição no mesmo carregador. Acesso só pela Edge Function gestao-api (service_role); RLS sem policies.';
comment on column public.gestao_carregador_reservas.carregador_id is 'gestao_carregadores.id reservado.';
comment on column public.gestao_carregador_reservas.pessoa_id is 'odoo_hr_employee.id de quem vai carregar.';
comment on column public.gestao_carregador_reservas.veiculo_id is 'gestao_veiculos.id que será carregado (opcional).';
comment on column public.gestao_carregador_reservas.inicio is 'Início da reserva.';
comment on column public.gestao_carregador_reservas.fim is 'Fim da reserva.';
comment on column public.gestao_carregador_reservas.cancelada is 'true = cancelada (mantida no histórico).';
comment on column public.gestao_carregador_reservas.criado_por is 'Usuário do portal que reservou.';
comment on column public.gestao_carregador_reservas.criado_em is 'Quando a reserva foi feita.';

-- Lançamento de carregamento pode indicar em qual carregador da empresa foi feito (vazio = externo)
alter table public.gestao_veiculo_registros add column if not exists carregador_id uuid references public.gestao_carregadores(id);
comment on column public.gestao_veiculo_registros.carregador_id is 'Carregador da empresa usado (gestao_carregadores.id); vazio = carregamento externo ou outro tipo de lançamento.';

-- ROLLBACK (manual):
-- alter table public.gestao_veiculo_registros drop column carregador_id;
-- drop table public.gestao_carregador_reservas, public.gestao_carregadores;
-- delete from public.usuario_areas where area_key = 'gestao_carregadores'; delete from public.rh_areas where key = 'gestao_carregadores';
