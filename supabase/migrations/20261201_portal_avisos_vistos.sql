-- Popups de parabéns do portal: registra quem já viu o aviso do dia (aniversário e tempo de empresa).
create table if not exists public.portal_avisos_vistos (
  usuario_id integer not null references public.usuarios_portal(id) on delete cascade,
  tipo text not null check (tipo in ('aniversario','tempo_empresa')),
  referencia date not null,
  visto_em timestamptz not null default now(),
  primary key (usuario_id, tipo, referencia)
);
alter table public.portal_avisos_vistos enable row level security;
comment on table public.portal_avisos_vistos is 'Popups de parabéns do portal (aniversário e tempo de empresa) que o colaborador já viu. Uma linha por usuário, tipo e dia, para o popup aparecer só uma vez no dia. Acesso só pela Edge Function avisos-api (service_role); RLS sem policies.';
comment on column public.portal_avisos_vistos.usuario_id is 'usuarios_portal.id de quem viu o popup.';
comment on column public.portal_avisos_vistos.tipo is 'aniversario ou tempo_empresa.';
comment on column public.portal_avisos_vistos.referencia is 'Dia (fuso America/Sao_Paulo) a que o popup se refere.';
comment on column public.portal_avisos_vistos.visto_em is 'Quando o colaborador fechou o popup.';
-- Rollback: drop table public.portal_avisos_vistos;
