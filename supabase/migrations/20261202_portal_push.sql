-- Avisos push do app do colaborador (/app): inscrições dos aparelhos e controle de envio da agenda de massagem.

-- 1) Inscrições push (uma linha por aparelho/navegador que ativou os avisos)
create table if not exists public.portal_push_inscricoes (
  id uuid primary key default gen_random_uuid(),
  usuario_id integer not null,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  ultimo_envio_em timestamptz,
  ultimo_erro text
);
create index if not exists portal_push_inscricoes_usuario_idx on public.portal_push_inscricoes (usuario_id) where ativo;
alter table public.portal_push_inscricoes enable row level security;
comment on table public.portal_push_inscricoes is 'Aparelhos que ativaram avisos push no app do colaborador (/app). Uma linha por navegador/aparelho. Acesso só pela Edge Function push-api (service_role); RLS sem policies.';
comment on column public.portal_push_inscricoes.usuario_id is 'usuarios_portal.id do dono do aparelho.';
comment on column public.portal_push_inscricoes.endpoint is 'URL única do serviço de push do navegador para este aparelho (chave da inscrição).';
comment on column public.portal_push_inscricoes.p256dh is 'Chave pública do aparelho (criptografia da mensagem push).';
comment on column public.portal_push_inscricoes.auth is 'Segredo de autenticação da inscrição (criptografia da mensagem push).';
comment on column public.portal_push_inscricoes.user_agent is 'Navegador/aparelho que fez a inscrição, só para diagnóstico.';
comment on column public.portal_push_inscricoes.ativo is 'false quando o usuário desativou ou o serviço de push respondeu que a inscrição expirou (404/410).';
comment on column public.portal_push_inscricoes.criado_em is 'Quando o aparelho ativou os avisos.';
comment on column public.portal_push_inscricoes.ultimo_envio_em is 'Último aviso entregue ao serviço de push para este aparelho.';
comment on column public.portal_push_inscricoes.ultimo_erro is 'Último erro de envio (texto curto), vazio quando o último envio deu certo.';

-- 2) Controle de envio: garante que cada aviso da massagem sai uma única vez por semana
create table if not exists public.massagem_push_envios (
  data_atendimento date not null,
  tipo text not null check (tipo in ('prioritarios','todos')),
  enviado_em timestamptz not null default now(),
  destinatarios integer,
  entregues integer,
  falhas integer,
  primary key (data_atendimento, tipo)
);
alter table public.massagem_push_envios enable row level security;
comment on table public.massagem_push_envios is 'Registro dos avisos push da agenda de massagem: um por semana e tipo (prioritarios = lista abriu para quem esteve na reunião; todos = prioridade acabou ou todos os prioritários responderam). A chave primária impede envio duplicado. Acesso só pela Edge Function push-api (service_role).';
comment on column public.massagem_push_envios.data_atendimento is 'Dia do atendimento (terça), igual a massagem_semanas.data_atendimento.';
comment on column public.massagem_push_envios.tipo is 'prioritarios ou todos.';
comment on column public.massagem_push_envios.enviado_em is 'Quando o envio foi iniciado.';
comment on column public.massagem_push_envios.destinatarios is 'Quantos aparelhos deveriam receber.';
comment on column public.massagem_push_envios.entregues is 'Quantos o serviço de push aceitou.';
comment on column public.massagem_push_envios.falhas is 'Quantos falharam (inscrições expiradas ficam inativas).';

-- 3) Agendamento: toda segunda, de 09:00 a 14:59 (America/Sao_Paulo), a cada minuto.
-- A função só envia quando a regra bate (lista aberta + prioritários, ou prioridade acabou/todos responderam).
select cron.schedule(
  'massagem-push-disparar',
  '* 12-17 * * 1',
  $$select net.http_post(
    url := 'https://igsoruvlyvydocdfatde.supabase.co/functions/v1/push-api',
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='service_role_key')),
    body := '{"action":"disparar"}'::jsonb,
    timeout_milliseconds := 30000);$$
);

-- Rollback:
--   select cron.unschedule('massagem-push-disparar');
--   drop table public.massagem_push_envios;
--   drop table public.portal_push_inscricoes;
