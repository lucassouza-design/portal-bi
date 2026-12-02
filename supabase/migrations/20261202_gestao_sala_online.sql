-- Sala online: o convite do Outlook gera o link do Teams (isOnlineMeeting) e não bloqueia horários sobrepostos
alter table gestao_salas add column if not exists online boolean not null default false;
comment on column gestao_salas.online is 'Sala virtual: a reserva cria reunião do Teams no convite do Outlook; permite reservas simultâneas';
insert into gestao_salas (nome, online) values ('Sala online (Teams)', true) on conflict (nome) do nothing;
-- ROLLBACK: delete from gestao_salas where nome='Sala online (Teams)' and not exists (select 1 from gestao_sala_reservas r where r.sala_id=gestao_salas.id); alter table gestao_salas drop column online;
