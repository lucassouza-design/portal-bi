-- Vínculo entre usuário do portal e funcionário/usuário do Odoo (só para o admin saber quem é quem e gerir licenças).
-- O portal e o Odoo são gestões separadas: este vínculo NÃO copia nome, e-mail, cargo etc.

create table if not exists public.portal_odoo_vinculo (
  usuario_id integer primary key references public.usuarios_portal(id) on delete cascade,
  odoo_employee_id integer not null,
  odoo_user_id integer,
  vinculado_em timestamptz not null default now(),
  vinculado_por text
);
create unique index if not exists portal_odoo_vinculo_employee_uq on public.portal_odoo_vinculo (odoo_employee_id);
alter table public.portal_odoo_vinculo enable row level security;

comment on table public.portal_odoo_vinculo is 'Liga cada usuário do portal (usuarios_portal) ao funcionário (hr.employee) e ao usuário (res.users) do Odoo, para o admin ver e gerir a licença Odoo em Usuários e acessos. Não sincroniza dados cadastrais. Acesso só pela Edge Function odoo-vinculo-api (service_role); RLS sem policies.';
comment on column public.portal_odoo_vinculo.usuario_id is 'usuarios_portal.id (um vínculo por usuário do portal).';
comment on column public.portal_odoo_vinculo.odoo_employee_id is 'ID do funcionário no Odoo (hr.employee.id). Único: um funcionário Odoo só liga a um usuário do portal.';
comment on column public.portal_odoo_vinculo.odoo_user_id is 'ID do usuário Odoo (res.users.id) do funcionário, ou vazio se não tem acesso/licença ao Odoo. Atualizado ao vincular e ao ativar/desativar.';
comment on column public.portal_odoo_vinculo.vinculado_em is 'Quando o vínculo foi criado.';
comment on column public.portal_odoo_vinculo.vinculado_por is 'Username do admin que criou o vínculo (ou "migracao" na carga inicial).';

-- Carga inicial: usa o que já estava ligado no cadastro de pessoas.
insert into public.portal_odoo_vinculo (usuario_id, odoo_employee_id, odoo_user_id, vinculado_por)
select u.id, u.odoo_employee_id, e.odoo_user_id, 'migracao'
from public.usuarios_portal u
join public.odoo_hr_employee e on e.id = u.odoo_employee_id
where u.odoo_employee_id is not null
on conflict do nothing;
