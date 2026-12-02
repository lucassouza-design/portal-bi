-- Gestão: visualização (A/B/C = 0/1/2) escolhida por usuário em cada aba. A última escolha é reaberta no próximo acesso.
create table if not exists gestao_preferencias (
  username text not null,
  aba text not null check (aba in ('adm','viagens','carros','agenda','salas','ponto','humor','docs_cert','consumo')),
  visao smallint not null check (visao between 0 and 2),
  atualizado_em timestamptz not null default now(),
  primary key (username, aba)
);
alter table gestao_preferencias enable row level security;
comment on table gestao_preferencias is 'Visualização (0=A, 1=B, 2=C) que cada usuário do portal escolheu em cada aba do menu Gestão. Acesso só pela Edge Function gestao-api (service_role)';
comment on column gestao_preferencias.username is 'Usuário do portal (usuarios_portal.username)';
comment on column gestao_preferencias.aba is 'Chave da aba: adm, viagens, carros, agenda, salas, ponto, humor, docs_cert, consumo';
comment on column gestao_preferencias.visao is 'Índice da visualização escolhida: 0 (A), 1 (B) ou 2 (C)';
comment on column gestao_preferencias.atualizado_em is 'Última vez que o usuário trocou a visualização';
