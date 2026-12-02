-- Módulos de gestão do Portal BI: viagens, carros, agenda comercial, salas de reunião e banco de horas (ponto).
-- Tudo acessado só pela Edge Function gestao-api (service_role); RLS ligado e sem policies.
-- pessoa_id = odoo_hr_employee.id (cadastro de pessoas do portal; o id é o mesmo do funcionário no Odoo).

-- 1) Áreas de acesso (usadas em usuario_areas). Na fase de teste só Lucas (1) e Vânia (31).
insert into public.rh_areas (key, label, ordem) values
  ('gestao_viagens', 'Gestão · Viagens', 10),
  ('gestao_carros', 'Gestão · Carros', 11),
  ('gestao_agenda', 'Gestão · Agenda comercial (ver e lançar a própria)', 12),
  ('gestao_agenda_todos', 'Gestão · Agenda comercial (ver todos)', 13),
  ('gestao_salas', 'Gestão · Salas de reunião', 14),
  ('gestao_ponto', 'Gestão · Ponto e banco de horas', 15)
on conflict (key) do nothing;
insert into public.usuario_areas (usuario_id, area_key)
select u, a from (values (1),(31)) us(u), (values ('gestao_viagens'),('gestao_carros'),('gestao_agenda'),('gestao_agenda_todos'),('gestao_salas'),('gestao_ponto')) ar(a)
on conflict do nothing;

-- 2) Viagens
create table if not exists public.gestao_viagens (
  id uuid primary key default gen_random_uuid(),
  pessoa_id integer not null,
  destino text not null,
  motivo text,
  data_ida date not null,
  data_volta date,
  passagem_comprada_em date,
  passagem_valor numeric(12,2),
  passagem_obs text,
  hotel_nome text,
  hotel_checkin date,
  hotel_checkout date,
  hotel_valor numeric(12,2),
  carro_locadora text,
  carro_retirada date,
  carro_devolucao date,
  carro_valor numeric(12,2),
  cancelada boolean not null default false,
  criado_por text,
  criado_em timestamptz not null default now(),
  check (data_volta is null or data_volta >= data_ida)
);
create index if not exists gestao_viagens_ida_idx on public.gestao_viagens (data_ida) where not cancelada;
alter table public.gestao_viagens enable row level security;
comment on table public.gestao_viagens is 'Viagens a trabalho: datas, passagem, hotel e carro alugado. O alerta de antecedência compara data_ida com passagem_comprada_em (meta: 15 dias). Acesso só pela Edge Function gestao-api (service_role); RLS sem policies.';
comment on column public.gestao_viagens.pessoa_id is 'odoo_hr_employee.id de quem viaja.';
comment on column public.gestao_viagens.destino is 'Cidade/país do destino.';
comment on column public.gestao_viagens.motivo is 'Motivo da viagem (cliente, instalação, feira etc.).';
comment on column public.gestao_viagens.data_ida is 'Data de ida da viagem.';
comment on column public.gestao_viagens.data_volta is 'Data de volta (vazio se ainda não definida).';
comment on column public.gestao_viagens.passagem_comprada_em is 'Dia em que a passagem foi comprada; vazio se ainda não comprada.';
comment on column public.gestao_viagens.passagem_valor is 'Valor da passagem em reais.';
comment on column public.gestao_viagens.passagem_obs is 'Observação da passagem (companhia, localizador).';
comment on column public.gestao_viagens.hotel_nome is 'Nome do hotel reservado.';
comment on column public.gestao_viagens.hotel_checkin is 'Data de check-in do hotel.';
comment on column public.gestao_viagens.hotel_checkout is 'Data de check-out do hotel.';
comment on column public.gestao_viagens.hotel_valor is 'Valor total da hospedagem em reais.';
comment on column public.gestao_viagens.carro_locadora is 'Locadora do carro alugado (vazio se não alugou).';
comment on column public.gestao_viagens.carro_retirada is 'Data de retirada do carro alugado.';
comment on column public.gestao_viagens.carro_devolucao is 'Data de devolução do carro alugado.';
comment on column public.gestao_viagens.carro_valor is 'Valor do aluguel em reais.';
comment on column public.gestao_viagens.cancelada is 'true quando a viagem foi cancelada (não apaga).';
comment on column public.gestao_viagens.criado_por is 'username do portal de quem lançou.';
comment on column public.gestao_viagens.criado_em is 'Quando foi lançada.';

-- 3) Carros da empresa
create table if not exists public.gestao_veiculos (
  id uuid primary key default gen_random_uuid(),
  placa text not null unique,
  modelo text not null,
  tipo text not null default 'combustao' check (tipo in ('combustao','eletrico','hibrido')),
  responsavel_pessoa_id integer,
  ativo boolean not null default true,
  obs text,
  criado_em timestamptz not null default now()
);
alter table public.gestao_veiculos enable row level security;
comment on table public.gestao_veiculos is 'Carros da empresa. Acesso só pela Edge Function gestao-api (service_role); RLS sem policies.';
comment on column public.gestao_veiculos.placa is 'Placa do veículo (única), em maiúsculas.';
comment on column public.gestao_veiculos.modelo is 'Marca e modelo.';
comment on column public.gestao_veiculos.tipo is 'combustao, eletrico ou hibrido (define se aceita lançamento de carregamento).';
comment on column public.gestao_veiculos.responsavel_pessoa_id is 'odoo_hr_employee.id do usuário alocado ao carro; vazio = carro livre para reserva.';
comment on column public.gestao_veiculos.ativo is 'false tira o carro das telas sem apagar o histórico.';
comment on column public.gestao_veiculos.obs is 'Observação livre.';
comment on column public.gestao_veiculos.criado_em is 'Quando o carro foi cadastrado.';

create table if not exists public.gestao_veiculo_reservas (
  id uuid primary key default gen_random_uuid(),
  veiculo_id uuid not null references public.gestao_veiculos(id),
  pessoa_id integer not null,
  inicio timestamptz not null,
  fim timestamptz not null,
  motivo text,
  cancelada boolean not null default false,
  criado_por text,
  criado_em timestamptz not null default now(),
  check (fim > inicio)
);
create index if not exists gestao_veiculo_reservas_idx on public.gestao_veiculo_reservas (veiculo_id, inicio) where not cancelada;
alter table public.gestao_veiculo_reservas enable row level security;
comment on table public.gestao_veiculo_reservas is 'Reservas de carro por período. A função gestao-api bloqueia sobreposição no mesmo veículo. Acesso só pela Edge Function gestao-api (service_role); RLS sem policies.';
comment on column public.gestao_veiculo_reservas.veiculo_id is 'gestao_veiculos.id reservado.';
comment on column public.gestao_veiculo_reservas.pessoa_id is 'odoo_hr_employee.id de quem vai usar.';
comment on column public.gestao_veiculo_reservas.inicio is 'Início da reserva.';
comment on column public.gestao_veiculo_reservas.fim is 'Fim da reserva.';
comment on column public.gestao_veiculo_reservas.motivo is 'Para que o carro será usado.';
comment on column public.gestao_veiculo_reservas.cancelada is 'true quando cancelada (libera o horário).';
comment on column public.gestao_veiculo_reservas.criado_por is 'username do portal de quem reservou.';
comment on column public.gestao_veiculo_reservas.criado_em is 'Quando foi reservada.';

create table if not exists public.gestao_veiculo_registros (
  id uuid primary key default gen_random_uuid(),
  veiculo_id uuid not null references public.gestao_veiculos(id),
  pessoa_id integer,
  tipo text not null check (tipo in ('manutencao','carregamento','combustivel')),
  data date not null,
  valor numeric(12,2),
  km integer,
  quantidade numeric(10,2),
  descricao text,
  nota_path text,
  cancelado boolean not null default false,
  criado_por text,
  criado_em timestamptz not null default now()
);
create index if not exists gestao_veiculo_registros_idx on public.gestao_veiculo_registros (veiculo_id, data desc) where not cancelado;
alter table public.gestao_veiculo_registros enable row level security;
comment on table public.gestao_veiculo_registros is 'Manutenção, carregamento elétrico e combustível dos carros, com foto da nota no bucket gestao-notas. Acesso só pela Edge Function gestao-api (service_role); RLS sem policies.';
comment on column public.gestao_veiculo_registros.veiculo_id is 'gestao_veiculos.id.';
comment on column public.gestao_veiculo_registros.pessoa_id is 'odoo_hr_employee.id de quem lançou/usou.';
comment on column public.gestao_veiculo_registros.tipo is 'manutencao, carregamento (elétrico/híbrido) ou combustivel.';
comment on column public.gestao_veiculo_registros.data is 'Data da despesa ou serviço.';
comment on column public.gestao_veiculo_registros.valor is 'Valor em reais.';
comment on column public.gestao_veiculo_registros.km is 'Quilometragem do odômetro no momento.';
comment on column public.gestao_veiculo_registros.quantidade is 'Litros (combustível) ou kWh (carregamento).';
comment on column public.gestao_veiculo_registros.descricao is 'Descrição do serviço ou posto.';
comment on column public.gestao_veiculo_registros.nota_path is 'Caminho da foto da nota no bucket privado gestao-notas.';
comment on column public.gestao_veiculo_registros.cancelado is 'true quando o lançamento foi cancelado.';
comment on column public.gestao_veiculo_registros.criado_por is 'username do portal de quem lançou.';
comment on column public.gestao_veiculo_registros.criado_em is 'Quando foi lançado.';

-- 4) Agenda comercial
create table if not exists public.gestao_agenda_eventos (
  id uuid primary key default gen_random_uuid(),
  pessoa_id integer not null,
  titulo text not null,
  cliente text,
  tipo text not null default 'visita' check (tipo in ('visita','reuniao','ligacao','feira','outro')),
  inicio timestamptz not null,
  fim timestamptz not null,
  local text,
  obs text,
  cancelado boolean not null default false,
  criado_por text,
  criado_em timestamptz not null default now(),
  check (fim >= inicio)
);
create index if not exists gestao_agenda_idx on public.gestao_agenda_eventos (pessoa_id, inicio) where not cancelado;
alter table public.gestao_agenda_eventos enable row level security;
comment on table public.gestao_agenda_eventos is 'Agenda dos vendedores (visitas, reuniões, ligações, feiras). Cada vendedor vê a sua; quem tem a área gestao_agenda_todos vê todas. Acesso só pela Edge Function gestao-api (service_role); RLS sem policies.';
comment on column public.gestao_agenda_eventos.pessoa_id is 'odoo_hr_employee.id do vendedor dono do compromisso.';
comment on column public.gestao_agenda_eventos.titulo is 'Título do compromisso.';
comment on column public.gestao_agenda_eventos.cliente is 'Cliente ou empresa visitada (texto livre).';
comment on column public.gestao_agenda_eventos.tipo is 'visita, reuniao, ligacao, feira ou outro.';
comment on column public.gestao_agenda_eventos.inicio is 'Início do compromisso.';
comment on column public.gestao_agenda_eventos.fim is 'Fim do compromisso.';
comment on column public.gestao_agenda_eventos.local is 'Local ou link da reunião.';
comment on column public.gestao_agenda_eventos.obs is 'Observação livre.';
comment on column public.gestao_agenda_eventos.cancelado is 'true quando o compromisso foi cancelado.';
comment on column public.gestao_agenda_eventos.criado_por is 'username do portal de quem lançou.';
comment on column public.gestao_agenda_eventos.criado_em is 'Quando foi lançado.';

-- 5) Salas de reunião
create table if not exists public.gestao_salas (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  capacidade integer,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
alter table public.gestao_salas enable row level security;
comment on table public.gestao_salas is 'Salas de reunião disponíveis para reserva (cadastradas na tela; começa vazia). Acesso só pela Edge Function gestao-api (service_role); RLS sem policies.';
comment on column public.gestao_salas.nome is 'Nome da sala (único).';
comment on column public.gestao_salas.capacidade is 'Número de lugares.';
comment on column public.gestao_salas.ativo is 'false tira a sala das telas sem apagar o histórico.';
comment on column public.gestao_salas.criado_em is 'Quando a sala foi cadastrada.';

create table if not exists public.gestao_sala_reservas (
  id uuid primary key default gen_random_uuid(),
  sala_id uuid not null references public.gestao_salas(id),
  pessoa_id integer not null,
  titulo text not null,
  inicio timestamptz not null,
  fim timestamptz not null,
  cancelada boolean not null default false,
  criado_por text,
  criado_em timestamptz not null default now(),
  check (fim > inicio)
);
create index if not exists gestao_sala_reservas_idx on public.gestao_sala_reservas (sala_id, inicio) where not cancelada;
alter table public.gestao_sala_reservas enable row level security;
comment on table public.gestao_sala_reservas is 'Reservas de sala de reunião; a função gestao-api bloqueia sobreposição na mesma sala. Acesso só pela Edge Function gestao-api (service_role); RLS sem policies.';
comment on column public.gestao_sala_reservas.sala_id is 'gestao_salas.id reservada.';
comment on column public.gestao_sala_reservas.pessoa_id is 'odoo_hr_employee.id de quem reservou.';
comment on column public.gestao_sala_reservas.titulo is 'Assunto da reunião.';
comment on column public.gestao_sala_reservas.inicio is 'Início da reserva.';
comment on column public.gestao_sala_reservas.fim is 'Fim da reserva.';
comment on column public.gestao_sala_reservas.cancelada is 'true quando cancelada (libera o horário).';
comment on column public.gestao_sala_reservas.criado_por is 'username do portal de quem reservou.';
comment on column public.gestao_sala_reservas.criado_em is 'Quando foi reservada.';

-- 6) Banco de horas (lançamento manual até haver integração com o relógio de ponto)
create table if not exists public.gestao_ponto_banco (
  id uuid primary key default gen_random_uuid(),
  pessoa_id integer not null,
  data date not null,
  minutos integer not null check (minutos <> 0),
  tipo text not null check (tipo in ('hora_extra','compensacao','ajuste')),
  obs text,
  cancelado boolean not null default false,
  criado_por text,
  criado_em timestamptz not null default now()
);
create index if not exists gestao_ponto_banco_idx on public.gestao_ponto_banco (pessoa_id, data) where not cancelado;
alter table public.gestao_ponto_banco enable row level security;
comment on table public.gestao_ponto_banco is 'Livro do banco de horas: horas extras (+), compensações (-) e ajustes. Lançamento manual enquanto não há integração com o sistema de ponto. Acesso só pela Edge Function gestao-api (service_role); RLS sem policies.';
comment on column public.gestao_ponto_banco.pessoa_id is 'odoo_hr_employee.id do colaborador.';
comment on column public.gestao_ponto_banco.data is 'Dia a que o lançamento se refere.';
comment on column public.gestao_ponto_banco.minutos is 'Minutos: positivo credita horas, negativo debita.';
comment on column public.gestao_ponto_banco.tipo is 'hora_extra, compensacao ou ajuste.';
comment on column public.gestao_ponto_banco.obs is 'Observação livre.';
comment on column public.gestao_ponto_banco.cancelado is 'true quando o lançamento foi cancelado.';
comment on column public.gestao_ponto_banco.criado_por is 'username do portal de quem lançou.';
comment on column public.gestao_ponto_banco.criado_em is 'Quando foi lançado.';

-- 7) Bucket privado para a foto das notas de carro
insert into storage.buckets (id, name, public) values ('gestao-notas', 'gestao-notas', false) on conflict (id) do nothing;

-- Rollback: drop table public.gestao_ponto_banco, public.gestao_sala_reservas, public.gestao_salas, public.gestao_agenda_eventos,
--   public.gestao_veiculo_registros, public.gestao_veiculo_reservas, public.gestao_veiculos, public.gestao_viagens;
--   delete from public.usuario_areas where area_key like 'gestao_%'; delete from public.rh_areas where key like 'gestao_%';
