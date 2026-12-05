begin;
alter table public.gestao_veiculo_checklists add column if not exists conferencia_obrigatoria boolean not null default false;
comment on column public.gestao_veiculo_checklists.conferencia_obrigatoria is 'Devolução do piloto que precisa de liberação operacional. Não muda vistorias anteriores.';
create table if not exists public.gestao_veiculo_conferencias (
 reserva_id uuid primary key references public.gestao_veiculo_reservas(id),
 veiculo_id uuid not null references public.gestao_veiculos(id),
 devolucao_id uuid not null unique references public.gestao_veiculo_checklists(id),
 status text not null check(status in ('aguardando_conferencia','aguardando_limpeza','pendencia','liberado')),
 observacao text,
 evidencia_path text,
 conferido_por text,
 atualizado_em timestamptz not null default now()
);
comment on table public.gestao_veiculo_conferencias is 'Liberação operacional da frota após devolução. Acesso apenas pela API do piloto.';
create index if not exists gestao_veiculo_conferencias_pendente on public.gestao_veiculo_conferencias(veiculo_id) where status <> 'liberado';
alter table public.gestao_veiculo_conferencias enable row level security;
revoke all on public.gestao_veiculo_conferencias from public,anon,authenticated;
grant select,insert,update on public.gestao_veiculo_conferencias to service_role;
create or replace function public.gestao_veiculo_abrir_conferencia() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.tipo='devolucao' and new.reserva_id is not null and new.conferencia_obrigatoria then
  insert into public.gestao_veiculo_conferencias(reserva_id,veiculo_id,devolucao_id,status)
  values(new.reserva_id,new.veiculo_id,new.id,
   case when new.sujeira in ('dentro','fora','ambos') then 'aguardando_limpeza' else 'aguardando_conferencia' end);
 end if;
 return new;
end $$;
revoke all on function public.gestao_veiculo_abrir_conferencia() from public,anon,authenticated;
drop trigger if exists gestao_veiculo_abrir_conferencia on public.gestao_veiculo_checklists;
create trigger gestao_veiculo_abrir_conferencia after insert on public.gestao_veiculo_checklists for each row execute function public.gestao_veiculo_abrir_conferencia();
create or replace function public.gestao_veiculo_validar_liberacao() returns trigger
language plpgsql set search_path='' as $$
begin
 if tg_table_name='gestao_veiculo_reservas' then
  if new.cancelada then return new; end if;
 else
  perform 1 from public.gestao_veiculos where id=new.veiculo_id for update;
  if new.tipo <> 'retirada' then return new; end if;
 end if;
 if tg_table_name='gestao_veiculo_reservas' then
  perform 1 from public.gestao_veiculos where id=new.veiculo_id for update;
 end if;
 if exists(select 1 from public.gestao_veiculo_conferencias g where g.veiculo_id=new.veiculo_id and g.status<>'liberado')
 then raise exception 'O veículo aguarda conferência ou limpeza.' using errcode='23P01'; end if;
 return new;
end $$;
revoke all on function public.gestao_veiculo_validar_liberacao() from public,anon,authenticated;
drop trigger if exists gestao_frota_liberacao_reserva on public.gestao_veiculo_reservas;
create trigger gestao_frota_liberacao_reserva before insert on public.gestao_veiculo_reservas for each row execute function public.gestao_veiculo_validar_liberacao();
drop trigger if exists gestao_frota_liberacao_retirada on public.gestao_veiculo_checklists;
create trigger gestao_frota_liberacao_retirada before insert on public.gestao_veiculo_checklists for each row execute function public.gestao_veiculo_validar_liberacao();
commit;