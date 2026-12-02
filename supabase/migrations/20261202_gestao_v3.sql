-- Gestão v3 (2026-12-02): carros (cadastro, CRLV, checklist, próxima manutenção), viagens (companhia, escalas, hora da compra),
-- agenda (participantes + Outlook), humor diário, documentos e certificados, áreas gestao_adm / gestao_humor / gestao_docs.
-- Rollback no fim do arquivo.

-- ── carros ──
alter table gestao_veiculos
  add column if not exists ano_fabricacao integer,
  add column if not exists renavam text,
  add column if not exists crlv_path text,
  add column if not exists km_atual integer,
  add column if not exists proxima_manutencao_data date,
  add column if not exists proxima_manutencao_km integer;
comment on column gestao_veiculos.ano_fabricacao is 'Ano de fabricação do veículo';
comment on column gestao_veiculos.renavam is 'Número do Renavam';
comment on column gestao_veiculos.crlv_path is 'Caminho no bucket gestao-notas do documento (CRLV) enviado';
comment on column gestao_veiculos.km_atual is 'Maior km informado em checklist ou lançamento (painel)';
comment on column gestao_veiculos.proxima_manutencao_data is 'Data prevista da próxima manutenção (gera alerta 30 dias antes)';
comment on column gestao_veiculos.proxima_manutencao_km is 'Km previsto da próxima manutenção (alerta 1.000 km antes)';

create table if not exists gestao_veiculo_checklists (
  id uuid primary key default gen_random_uuid(),
  veiculo_id uuid not null references gestao_veiculos(id),
  pessoa_id integer not null,
  tipo text not null default 'retirada' check (tipo in ('retirada','devolucao')),
  km integer not null,
  foto_frente_path text, foto_traseira_path text, foto_esquerda_path text, foto_direita_path text, foto_painel_path text,
  obs text,
  criado_por text,
  criado_em timestamptz not null default now()
);
alter table gestao_veiculo_checklists enable row level security;
comment on table gestao_veiculo_checklists is 'Checklist de retirada/devolução do carro: km do painel e fotos (frente, traseira, laterais e painel) no bucket gestao-notas';
comment on column gestao_veiculo_checklists.id is 'Identificador do checklist';
comment on column gestao_veiculo_checklists.veiculo_id is 'Carro (gestao_veiculos.id)';
comment on column gestao_veiculo_checklists.pessoa_id is 'Quem retirou/devolveu (odoo_hr_employee.id)';
comment on column gestao_veiculo_checklists.tipo is 'retirada ou devolucao';
comment on column gestao_veiculo_checklists.km is 'Km lido no painel';
comment on column gestao_veiculo_checklists.foto_frente_path is 'Foto da frente (bucket gestao-notas)';
comment on column gestao_veiculo_checklists.foto_traseira_path is 'Foto da traseira (bucket gestao-notas)';
comment on column gestao_veiculo_checklists.foto_esquerda_path is 'Foto da lateral esquerda (bucket gestao-notas)';
comment on column gestao_veiculo_checklists.foto_direita_path is 'Foto da lateral direita (bucket gestao-notas)';
comment on column gestao_veiculo_checklists.foto_painel_path is 'Foto do painel central (bucket gestao-notas)';
comment on column gestao_veiculo_checklists.obs is 'Observações (avarias, limpeza etc.)';
comment on column gestao_veiculo_checklists.criado_por is 'Usuário do portal que registrou';
comment on column gestao_veiculo_checklists.criado_em is 'Momento do registro';

-- ── viagens ──
alter table gestao_viagens
  add column if not exists companhia text,
  add column if not exists escalas text,
  add column if not exists passagem_comprada_hora text;
comment on column gestao_viagens.companhia is 'Companhia aérea';
comment on column gestao_viagens.escalas is 'Aeroportos de escala/conexão (texto livre, ex.: GRU, CWB)';
comment on column gestao_viagens.passagem_comprada_hora is 'Hora da compra da passagem (HH:MM, horário de Brasília)';

-- ── agenda ──
alter table gestao_agenda_eventos
  add column if not exists participantes integer[] not null default '{}',
  add column if not exists outlook_event_id text,
  add column if not exists outlook_status text;
comment on column gestao_agenda_eventos.participantes is 'Pessoas convidadas (odoo_hr_employee.id), além do dono do compromisso';
comment on column gestao_agenda_eventos.outlook_event_id is 'Id do evento criado no Outlook do dono (Microsoft Graph)';
comment on column gestao_agenda_eventos.outlook_status is 'created, failed ou skipped';

-- ── humor diário ──
create table if not exists gestao_humor (
  id uuid primary key default gen_random_uuid(),
  pessoa_id integer not null,
  data date not null,
  nivel smallint not null check (nivel between 1 and 5),
  comentario text,
  registrado_por text,
  criado_em timestamptz not null default now(),
  unique (pessoa_id, data)
);
alter table gestao_humor enable row level security;
comment on table gestao_humor is 'Como a pessoa está se sentindo no dia (1 a 5). Uma resposta por pessoa por dia; só o RH/gestão vê o relatório';
comment on column gestao_humor.id is 'Identificador';
comment on column gestao_humor.pessoa_id is 'Pessoa (odoo_hr_employee.id)';
comment on column gestao_humor.data is 'Dia da resposta (horário de Brasília)';
comment on column gestao_humor.nivel is '1 muito mal, 2 mal, 3 normal, 4 bem, 5 muito bem';
comment on column gestao_humor.comentario is 'Comentário opcional, visível só para RH/gestão';
comment on column gestao_humor.registrado_por is 'Usuário que registrou (a própria pessoa ou o gestor, no caso de técnicos sem login)';
comment on column gestao_humor.criado_em is 'Momento do registro';

-- ── documentos e certificados ──
create table if not exists gestao_pessoa_documentos (
  id uuid primary key default gen_random_uuid(),
  pessoa_id integer not null,
  tipo text not null,
  titulo text,
  emissao date,
  validade date,
  arquivo_path text,
  validado boolean not null default false,
  validado_por text,
  validado_em timestamptz,
  cancelado boolean not null default false,
  criado_por text,
  criado_em timestamptz not null default now()
);
alter table gestao_pessoa_documentos enable row level security;
comment on table gestao_pessoa_documentos is 'Documentos e certificados de técnicos (NR-10, NR-35, ASO etc.) com validade e validação pelo RH';
comment on column gestao_pessoa_documentos.id is 'Identificador';
comment on column gestao_pessoa_documentos.pessoa_id is 'Pessoa (odoo_hr_employee.id)';
comment on column gestao_pessoa_documentos.tipo is 'NR-10, NR-35, NR-12, ASO, Certificado, Outro';
comment on column gestao_pessoa_documentos.titulo is 'Descrição curta (ex.: nome do curso)';
comment on column gestao_pessoa_documentos.emissao is 'Data de emissão';
comment on column gestao_pessoa_documentos.validade is 'Data de validade (alerta 30 dias antes)';
comment on column gestao_pessoa_documentos.arquivo_path is 'Arquivo (PDF ou JPEG) no bucket gestao-notas';
comment on column gestao_pessoa_documentos.validado is 'RH conferiu o documento';
comment on column gestao_pessoa_documentos.validado_por is 'Usuário do RH que validou';
comment on column gestao_pessoa_documentos.validado_em is 'Momento da validação';
comment on column gestao_pessoa_documentos.cancelado is 'Excluído da lista (histórico mantido)';
comment on column gestao_pessoa_documentos.criado_por is 'Usuário que enviou';
comment on column gestao_pessoa_documentos.criado_em is 'Momento do envio';

-- ── áreas novas (liberadas só a Lucas 1 e Vânia 31 durante o teste) ──
insert into rh_areas (key, label, ordem) values
  ('gestao_adm', 'Gestão · Visão do gestor (ADM)', 90),
  ('gestao_humor', 'Gestão · Como estou hoje', 91),
  ('gestao_docs', 'Gestão · Documentos e certificados (RH)', 92)
on conflict (key) do nothing;
insert into usuario_areas (usuario_id, area_key)
select u, a from (values (1),(31)) x(u), (values ('gestao_adm'),('gestao_humor'),('gestao_docs')) y(a)
on conflict do nothing;

-- ROLLBACK (manual):
-- drop table gestao_veiculo_checklists, gestao_humor, gestao_pessoa_documentos;
-- alter table gestao_veiculos drop column ano_fabricacao, drop column renavam, drop column crlv_path, drop column km_atual, drop column proxima_manutencao_data, drop column proxima_manutencao_km;
-- alter table gestao_viagens drop column companhia, drop column escalas, drop column passagem_comprada_hora;
-- alter table gestao_agenda_eventos drop column participantes, drop column outlook_event_id, drop column outlook_status;
-- delete from usuario_areas where area_key in ('gestao_adm','gestao_humor','gestao_docs'); delete from rh_areas where key in ('gestao_adm','gestao_humor','gestao_docs');
