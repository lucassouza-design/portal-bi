begin;
alter table public.gestao_veiculos add column if not exists intervalo_min integer not null default 0 check(intervalo_min between 0 and 180);
alter table public.gestao_veiculos add column if not exists avarias_conhecidas text;
comment on column public.gestao_veiculos.avarias_conhecidas is 'Danos conhecidos apresentados antes da vistoria; não reutiliza observações internas.';
alter table public.gestao_veiculo_checklists
 add column if not exists reserva_id uuid references public.gestao_veiculo_reservas(id),
 add column if not exists nivel integer check(nivel between 0 and 4),
 add column if not exists sujeira text check(sujeira in ('nao','dentro','fora','ambos')),
 add column if not exists foto_dentro_path text,
 add column if not exists foto_fora_path text,
 add column if not exists nova_avaria boolean,
 add column if not exists foto_avaria_path text;
create unique index if not exists gestao_veiculo_vistoria_por_reserva on public.gestao_veiculo_checklists(reserva_id,tipo) where reserva_id is not null;
alter table public.gestao_veiculo_registros add column if not exists reserva_id uuid references public.gestao_veiculo_reservas(id);
alter table public.gestao_veiculo_registros drop constraint if exists gestao_veiculo_registros_tipo_check;
alter table public.gestao_veiculo_registros add constraint gestao_veiculo_registros_tipo_check check(tipo in ('manutencao','carregamento','combustivel','pedagio'));
create table if not exists public.gestao_veiculo_bloqueios (
 id uuid primary key default gen_random_uuid(), veiculo_id uuid not null references public.gestao_veiculos(id),
 inicio timestamptz not null,fim timestamptz not null, motivo text not null,
 criado_por text not null,criado_em timestamptz not null default now(),cancelado boolean not null default false,check(fim>inicio));
create index if not exists gestao_veiculo_bloqueios_periodo on public.gestao_veiculo_bloqueios(veiculo_id,inicio,fim) where not cancelado;
create table if not exists public.gestao_veiculo_revisoes (
 reserva_id uuid primary key references public.gestao_veiculo_reservas(id),observacao text not null, gestor text not null, resolvido_em timestamptz not null default now());
alter table public.gestao_veiculo_bloqueios enable row level security;
alter table public.gestao_veiculo_revisoes enable row level security;
revoke all on public.gestao_veiculo_bloqueios,public.gestao_veiculo_revisoes from public,anon,authenticated;
grant select,insert,update on public.gestao_veiculo_bloqueios,public.gestao_veiculo_revisoes to service_role;
comment on table public.gestao_veiculo_bloqueios is 'Períodos operacionais indisponíveis da frota; somente a API de Gestão consulta e grava.';
comment on table public.gestao_veiculo_revisoes is 'Tratativa do gestor para as pendências de uma devolução.';
comment on column public.gestao_veiculo_checklists.reserva_id is 'Identifica a reserva da retirada/devolução; nulo para vistoria anterior à integração.';
comment on column public.gestao_veiculo_checklists.nivel is 'Leitura do marcador em quartos (0 vazio a 4 cheio); bateria em elétricos.';
comment on column public.gestao_veiculo_registros.reserva_id is 'Vínculo opcional entre custo e reserva de frota.';
create or replace function public.gestao_veiculo_conferir_periodo() returns trigger
language plpgsql set search_path='' as $$
declare intervalo interval;
begin
 if tg_table_name='gestao_veiculo_reservas' then
  if new.cancelada then
   if exists(select 1 from public.gestao_veiculo_checklists c where c.reserva_id=new.id and c.tipo='retirada') then
     raise exception 'Não é possível cancelar após a retirada.' using errcode='23514';
   end if;
   return new;
  end if;
 else
  if new.cancelado then return new; end if;
 end if;
 select make_interval(mins=>v.intervalo_min) into intervalo
 from public.gestao_veiculos v where v.id=new.veiculo_id and v.ativo for update;
 if not found then raise exception 'Veículo indisponível.' using errcode='23514'; end if;
 if exists(select 1 from public.gestao_veiculo_reservas r where r.veiculo_id=new.veiculo_id and not r.cancelada
 and (tg_table_name<>'gestao_veiculo_reservas' or r.id<>new.id)
 and r.inicio<new.fim+intervalo and r.fim>new.inicio-intervalo)
 or exists(select 1 from public.gestao_veiculo_bloqueios x where x.veiculo_id=new.veiculo_id and not x.cancelado
 and (tg_table_name<>'gestao_veiculo_bloqueios' or x.id<>new.id) and x.inicio<new.fim+intervalo and x.fim>new.inicio-intervalo)
 then raise exception 'Já existe reserva ou bloqueio nesse período (incluindo o intervalo).' using errcode='23P01'; end if;
 return new;
end $$;
revoke all on function public.gestao_veiculo_conferir_periodo() from public,anon,authenticated;
drop trigger if exists gestao_veiculo_periodo_reserva on public.gestao_veiculo_reservas;
create trigger gestao_veiculo_periodo_reserva before insert or update of inicio,fim,veiculo_id,cancelada on public.gestao_veiculo_reservas for each row execute function public.gestao_veiculo_conferir_periodo();
drop trigger if exists gestao_veiculo_periodo_bloqueio on public.gestao_veiculo_bloqueios;
create trigger gestao_veiculo_periodo_bloqueio before insert or update of inicio,fim,veiculo_id,cancelado on public.gestao_veiculo_bloqueios for each row execute function public.gestao_veiculo_conferir_periodo();
create or replace function public.gestao_veiculo_vistoria_conferir() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.reserva_id is null then return new; end if;
 perform 1 from public.gestao_veiculo_reservas r where r.id=new.reserva_id and r.veiculo_id=new.veiculo_id and r.pessoa_id=new.pessoa_id and not r.cancelada for update;
 if not found then raise exception 'A vistoria precisa de uma reserva ativa.' using errcode='23514'; end if;
 if new.tipo='devolucao' and not exists(select 1 from public.gestao_veiculo_checklists c where c.reserva_id=new.reserva_id and c.tipo='retirada' and c.km<=new.km)
 then raise exception 'A devolução precisa de uma retirada válida.' using errcode='23514'; end if;
 return new;
end $$;
revoke all on function public.gestao_veiculo_vistoria_conferir() from public,anon,authenticated;
drop trigger if exists gestao_veiculo_vistoria_conferir on public.gestao_veiculo_checklists;
create trigger gestao_veiculo_vistoria_conferir before insert on public.gestao_veiculo_checklists for each row execute function public.gestao_veiculo_vistoria_conferir();
commit;