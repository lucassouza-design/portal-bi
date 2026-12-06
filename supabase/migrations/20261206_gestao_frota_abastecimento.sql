begin;
alter table public.gestao_veiculo_registros
 add column if not exists abastecimento_ref uuid,
 add column if not exists pago_por text check (pago_por in ('proprio_bolso','cartao_corporativo')),
 add column if not exists posto text,
 add column if not exists odoo_despesa_id bigint,
 add column if not exists odoo_situacao text check (odoo_situacao in ('pendente','enviando','rascunho','sem_reembolso')),
 add column if not exists odoo_tentativa_em timestamptz;
create unique index if not exists gestao_abastecimento_ref_uniq on public.gestao_veiculo_registros(abastecimento_ref) where abastecimento_ref is not null;
comment on column public.gestao_veiculo_registros.pago_por is 'Quem pagou o abastecimento. Não classifica finalidade de uso do carro.';
comment on column public.gestao_veiculo_registros.odoo_despesa_id is 'ID do rascunho em Despesas do Odoo, quando pago pelo colaborador.';
comment on column public.gestao_veiculo_registros.abastecimento_ref is 'Identificador único da operação, usado para evitar duplicação no Portal e na integração.';
comment on column public.gestao_veiculo_registros.odoo_situacao is 'Situação do envio; decisão financeira de aprovar e pagar continua no Odoo.';
commit;