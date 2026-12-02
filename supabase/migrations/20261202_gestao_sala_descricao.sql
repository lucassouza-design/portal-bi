-- Reserva de sala: descrição da reunião (vai no corpo do convite do Outlook) e área da aba de consumo (água e energia)
alter table gestao_sala_reservas add column if not exists descricao text;
comment on column gestao_sala_reservas.descricao is 'Descrição/pauta da reunião, enviada no corpo do convite do Outlook';
insert into rh_areas (key, label, ordem) values ('gestao_consumo', 'Gestão · Consumo de água e energia', 93) on conflict (key) do nothing;
insert into usuario_areas (usuario_id, area_key) values (1, 'gestao_consumo'), (31, 'gestao_consumo') on conflict do nothing;
-- ROLLBACK: alter table gestao_sala_reservas drop column descricao; delete from usuario_areas where area_key='gestao_consumo'; delete from rh_areas where key='gestao_consumo';
