-- Como a pessoa quer ser chamada no portal (saudação, menu e popups). O nome oficial continua no Odoo.
alter table public.usuarios_portal add column if not exists apelido text;
comment on column public.usuarios_portal.apelido is 'Como a pessoa quer ser chamada no portal (saudação "Olá", menu e popups de parabéns). Nulo = usa o primeiro nome. O nome oficial continua em nome / Odoo.';
-- Rollback: alter table public.usuarios_portal drop column apelido;
