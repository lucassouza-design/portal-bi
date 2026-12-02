-- Reserva de sala: participantes e convite do Outlook; cria as duas salas iniciais.
-- Rollback: alter table gestao_sala_reservas drop column participantes, drop column outlook_event_id, drop column outlook_status;
--           delete from gestao_salas where nome in ('Sala Cozac','Casa 3') and not exists (select 1 from gestao_sala_reservas r where r.sala_id = gestao_salas.id);
alter table public.gestao_sala_reservas
  add column if not exists participantes integer[] not null default '{}',
  add column if not exists outlook_event_id text,
  add column if not exists outlook_status text;
comment on column public.gestao_sala_reservas.participantes is 'IDs de odoo_hr_employee convidados para a reunião (recebem o convite do Outlook).';
comment on column public.gestao_sala_reservas.outlook_event_id is 'ID do evento criado no Outlook do organizador via Microsoft Graph (para apagar ao cancelar).';
comment on column public.gestao_sala_reservas.outlook_status is 'Resultado do convite: created, failed ou skipped (sem credenciais ou sem e-mail).';
insert into public.gestao_salas (nome, capacidade) values ('Sala Cozac', null), ('Casa 3', null) on conflict (nome) do nothing;
