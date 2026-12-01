-- Folgas (day off) e férias cadastradas pelo RH no portal. Alimenta os avisos do sino ("Fulano entra de folga/férias").
create table if not exists public.portal_ausencias (
  id uuid primary key default gen_random_uuid(),
  odoo_employee_id integer not null,
  tipo text not null check (tipo in ('folga','ferias')),
  inicio date not null,
  fim date not null,
  obs text,
  cancelada boolean not null default false,
  criado_por text,
  criado_em timestamptz not null default now(),
  check (fim >= inicio)
);
create index if not exists portal_ausencias_inicio_idx on public.portal_ausencias (inicio) where not cancelada;
alter table public.portal_ausencias enable row level security;
comment on table public.portal_ausencias is 'Folgas (day off) e férias cadastradas pelo RH no portal, uma linha por período. Alimenta os avisos do sino do RH (2 dias antes, 1 dia antes e no dia). Acesso só pela Edge Function avisos-api (service_role); RLS sem policies.';
comment on column public.portal_ausencias.odoo_employee_id is 'odoo_hr_employee.id de quem sai de folga ou férias.';
comment on column public.portal_ausencias.tipo is 'folga ou ferias.';
comment on column public.portal_ausencias.inicio is 'Primeiro dia da ausência.';
comment on column public.portal_ausencias.fim is 'Último dia da ausência (igual ao início para 1 dia).';
comment on column public.portal_ausencias.obs is 'Observação livre do RH (ex.: cobertura).';
comment on column public.portal_ausencias.cancelada is 'true quando o RH cancelou o lançamento (não apaga, só some dos avisos).';
comment on column public.portal_ausencias.criado_por is 'username do portal de quem cadastrou.';
comment on column public.portal_ausencias.criado_em is 'Quando foi cadastrada.';
-- Rollback: drop table public.portal_ausencias;
