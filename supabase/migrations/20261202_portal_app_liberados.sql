-- App do colaborador (/app) em fase de teste: só usuários desta tabela entram; os demais veem "App em teste".
create table if not exists public.portal_app_liberados (
  usuario_id integer primary key,
  liberado_em timestamptz not null default now()
);
alter table public.portal_app_liberados enable row level security;
comment on table public.portal_app_liberados is 'Usuários do portal que podem usar o app do colaborador (/app) durante a fase de teste. Quem não está aqui vê a tela "App em teste" ao entrar. Para liberar geral, trocar a regra da ação "acesso" da Edge Function push-api. Acesso só pela push-api (service_role); RLS sem policies.';
comment on column public.portal_app_liberados.usuario_id is 'usuarios_portal.id liberado.';
comment on column public.portal_app_liberados.liberado_em is 'Quando foi liberado.';
insert into public.portal_app_liberados (usuario_id) values (1), (31) on conflict do nothing; -- Lucas e Vânia
-- Rollback: drop table public.portal_app_liberados;  (e remover a checagem "acesso" do app)
