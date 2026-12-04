-- Aba Água do Gestão: reservatórios (Sabesp, reuso, cisterna de captação), leituras de nível e controle de pastilhas de cloro.
-- Acesso só pela Edge Function gestao-api / push-api (service_role); RLS ligado e sem policies.
-- pessoa_id = odoo_hr_employee.id.

create table if not exists public.gestao_agua_reservatorios (
  id uuid primary key default gen_random_uuid(),
  chave text not null unique,
  nome text not null,
  descricao text,
  capacidade_l integer,
  ordem integer not null default 0,
  ativo boolean not null default true
);
alter table public.gestao_agua_reservatorios enable row level security;
comment on table public.gestao_agua_reservatorios is 'Reservatórios de água monitorados (caixa Sabesp, caixa de reuso, cisterna de captação de reuso). Acesso só pelas Edge Functions (service_role); RLS sem policies.';
comment on column public.gestao_agua_reservatorios.chave is 'sabesp, reuso ou cisterna.';
comment on column public.gestao_agua_reservatorios.nome is 'Nome exibido na tela.';
comment on column public.gestao_agua_reservatorios.descricao is 'Texto curto sob o nome.';
comment on column public.gestao_agua_reservatorios.capacidade_l is 'Capacidade em litros; vazio = não informada (a tela mostra só a porcentagem).';
comment on column public.gestao_agua_reservatorios.ordem is 'Ordem na tela.';
comment on column public.gestao_agua_reservatorios.ativo is 'false tira o reservatório da tela.';
insert into public.gestao_agua_reservatorios (chave, nome, descricao, capacidade_l, ordem) values
  ('sabesp', 'Caixa d''água Sabesp', 'Rede pública', 1000, 1),
  ('reuso', 'Caixa d''água de reuso', 'Tratada com pastilhas de cloro', 1000, 2),
  ('cisterna', 'Cisterna de captação de reuso', 'Recebe a água de reuso', 1800, 3)
on conflict (chave) do nothing;

create table if not exists public.gestao_agua_leituras (
  id uuid primary key default gen_random_uuid(),
  reservatorio_id uuid not null references public.gestao_agua_reservatorios(id),
  nivel_pct numeric(5,1) not null check (nivel_pct >= 0 and nivel_pct <= 100),
  origem text not null default 'manual' check (origem in ('manual','sensor')),
  pessoa_id integer,
  foto_path text,
  obs text,
  lido_em timestamptz not null default now(),
  cancelada boolean not null default false,
  criado_por text,
  criado_em timestamptz not null default now()
);
create index if not exists gestao_agua_leituras_idx on public.gestao_agua_leituras (reservatorio_id, lido_em desc) where not cancelada;
alter table public.gestao_agua_leituras enable row level security;
comment on table public.gestao_agua_leituras is 'Leituras do nível dos reservatórios, manuais (com foto do visor) ou, no futuro, de sensor. Acesso só pelas Edge Functions (service_role); RLS sem policies.';
comment on column public.gestao_agua_leituras.reservatorio_id is 'gestao_agua_reservatorios.id.';
comment on column public.gestao_agua_leituras.nivel_pct is 'Nível em porcentagem (0 a 100).';
comment on column public.gestao_agua_leituras.origem is 'manual ou sensor.';
comment on column public.gestao_agua_leituras.pessoa_id is 'odoo_hr_employee.id de quem leu (vazio no sensor).';
comment on column public.gestao_agua_leituras.foto_path is 'Caminho da foto do visor no bucket gestao-notas.';
comment on column public.gestao_agua_leituras.obs is 'Observação livre.';
comment on column public.gestao_agua_leituras.lido_em is 'Momento da leitura.';
comment on column public.gestao_agua_leituras.cancelada is 'true = lançamento cancelado (mantido no histórico).';
comment on column public.gestao_agua_leituras.criado_por is 'Usuário do portal que lançou.';
comment on column public.gestao_agua_leituras.criado_em is 'Quando foi lançado.';

create table if not exists public.gestao_agua_pastilhas (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('compra','troca')),
  data date not null,
  quantidade text,
  lote text,
  pessoa_id integer,
  obs text,
  cancelado boolean not null default false,
  criado_por text,
  criado_em timestamptz not null default now()
);
create index if not exists gestao_agua_pastilhas_idx on public.gestao_agua_pastilhas (data desc) where not cancelado;
alter table public.gestao_agua_pastilhas enable row level security;
comment on table public.gestao_agua_pastilhas is 'Compras e trocas das pastilhas de cloro da água de reuso. A próxima troca = última troca + ciclo (gestao_agua_config). Acesso só pelas Edge Functions (service_role); RLS sem policies.';
comment on column public.gestao_agua_pastilhas.tipo is 'compra ou troca.';
comment on column public.gestao_agua_pastilhas.data is 'Data da compra ou da troca.';
comment on column public.gestao_agua_pastilhas.quantidade is 'Quantidade (texto livre, ex.: 2 kg, 12 pastilhas).';
comment on column public.gestao_agua_pastilhas.lote is 'Lote ou nota da compra.';
comment on column public.gestao_agua_pastilhas.pessoa_id is 'odoo_hr_employee.id de quem comprou ou trocou.';
comment on column public.gestao_agua_pastilhas.obs is 'Observação livre.';
comment on column public.gestao_agua_pastilhas.cancelado is 'true = lançamento cancelado.';
comment on column public.gestao_agua_pastilhas.criado_por is 'Usuário do portal que lançou.';
comment on column public.gestao_agua_pastilhas.criado_em is 'Quando foi lançado.';

create table if not exists public.gestao_agua_config (
  id integer primary key default 1 check (id = 1),
  ciclo_dias integer not null default 30 check (ciclo_dias between 1 and 365),
  limite_amarelo integer not null default 50 check (limite_amarelo between 1 and 99),
  limite_vermelho integer not null default 30 check (limite_vermelho between 1 and 99),
  avisos_dias integer[] not null default '{3,2,1}'
);
alter table public.gestao_agua_config enable row level security;
insert into public.gestao_agua_config (id) values (1) on conflict do nothing;
comment on table public.gestao_agua_config is 'Configuração única da aba Água: ciclo das pastilhas, limites de cor do nível e dias de aviso antes da troca. Acesso só pelas Edge Functions (service_role); RLS sem policies.';
comment on column public.gestao_agua_config.ciclo_dias is 'Dias entre uma troca de pastilha e a próxima.';
comment on column public.gestao_agua_config.limite_amarelo is 'Nível (%) igual ou abaixo do qual o reservatório fica amarelo.';
comment on column public.gestao_agua_config.limite_vermelho is 'Nível (%) igual ou abaixo do qual o reservatório fica vermelho.';
comment on column public.gestao_agua_config.avisos_dias is 'Quantos dias antes da troca o aviso é enviado (um aviso por valor).';

create table if not exists public.gestao_agua_avisos (
  data_troca date not null,
  dias_antes integer not null,
  enviado_em timestamptz not null default now(),
  destinatarios integer,
  entregues integer,
  primary key (data_troca, dias_antes)
);
alter table public.gestao_agua_avisos enable row level security;
comment on table public.gestao_agua_avisos is 'Avisos push já enviados da troca de pastilhas (um por data de troca e dias de antecedência); a chave primária impede envio duplicado. Acesso só pela Edge Function push-api (service_role).';
comment on column public.gestao_agua_avisos.data_troca is 'Data prevista da troca a que o aviso se refere.';
comment on column public.gestao_agua_avisos.dias_antes is 'Quantos dias antes da troca o aviso foi enviado.';
comment on column public.gestao_agua_avisos.enviado_em is 'Quando o envio foi iniciado.';
comment on column public.gestao_agua_avisos.destinatarios is 'Quantos aparelhos deveriam receber.';
comment on column public.gestao_agua_avisos.entregues is 'Quantos o serviço de push aceitou.';

-- Agendamento diário às 08:00 (America/Sao_Paulo) = 11:00 UTC
select cron.schedule(
  'agua-pastilhas-avisar',
  '0 11 * * *',
  $$select net.http_post(
    url := 'https://igsoruvlyvydocdfatde.supabase.co/functions/v1/push-api',
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='service_role_key')),
    body := '{"action":"agua_pastilhas"}'::jsonb,
    timeout_milliseconds := 30000);$$
);

-- ROLLBACK (manual):
-- select cron.unschedule('agua-pastilhas-avisar');
-- drop table public.gestao_agua_avisos, public.gestao_agua_config, public.gestao_agua_pastilhas, public.gestao_agua_leituras, public.gestao_agua_reservatorios;

-- Destinatários do aviso das pastilhas (independente da aba): Marcelo (usuário 2) e Lucymara (usuário 3)
create table if not exists public.gestao_agua_destinatarios (usuario_id integer primary key, criado_em timestamptz not null default now());
alter table public.gestao_agua_destinatarios enable row level security;
comment on table public.gestao_agua_destinatarios is 'Usuários do portal que recebem o aviso push da troca de pastilhas de cloro, independente de terem a aba Água (área gestao_consumo). Acesso só pela Edge Function push-api (service_role); RLS sem policies.';
comment on column public.gestao_agua_destinatarios.usuario_id is 'usuarios_portal.id.';
comment on column public.gestao_agua_destinatarios.criado_em is 'Quando foi incluído.';
insert into public.gestao_agua_destinatarios (usuario_id) values (2), (3) on conflict do nothing;

-- 2026-12-04: avisos DESLIGADOS a pedido do Lucas (a decidir na implantação). Para religar, reagendar o cron:
-- select cron.schedule('agua-pastilhas-avisar','0 11 * * *', $$select net.http_post(url:='https://igsoruvlyvydocdfatde.supabase.co/functions/v1/push-api', headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='service_role_key')), body:='{"action":"agua_pastilhas"}'::jsonb, timeout_milliseconds:=30000);$$);
