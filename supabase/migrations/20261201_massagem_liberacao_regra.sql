-- Massagem: regra de liberação da agenda para quem não esteve na reunião.
-- Antes: prioridade de 30 min (prioridade_ate) e depois liberado para todos.
-- Agora: quem esteve na reunião (massagem_prioridades) reserva/recusa a qualquer momento.
--   Os demais só reservam quando TODOS os prioritários já responderam (reservaram ou recusaram),
--   ou a partir das 00:00 (America/Sao_Paulo) do dia do atendimento (dia seguinte à reunião).
--   Quem não preencher fica com horário vago.
-- Rollback: reaplicar a definição anterior (condição: now()<w.prioridade_ate and pendentes and not pref).
create or replace function public.massagem_responder(p_data date, p_employee integer, p_slot integer, p_action text)
returns jsonb language plpgsql set search_path to '' as $function$
declare w public.massagem_semanas%rowtype; pref boolean; pendentes boolean;
begin
select * into w from public.massagem_semanas where data_atendimento=p_data for update;
if not found or not w.liberado then raise exception 'Agenda indisponivel'; end if;
if not exists(select 1 from public.odoo_hr_employee where id=p_employee and active) then raise exception 'Funcionario inativo'; end if;
if now() >= ((p_data + time '13:00') at time zone 'America/Sao_Paulo') then raise exception 'Prazo encerrado'; end if;
select exists(select 1 from public.massagem_prioridades where data_atendimento=p_data and employee_id=p_employee and not recusou) into pref;
select exists(select 1 from public.massagem_prioridades pr where pr.data_atendimento=p_data and not pr.recusou and not exists(select 1 from public.massagem_reservas r where r.data_atendimento=p_data and r.employee_id=pr.employee_id)) into pendentes;
if p_action='decline' then
if exists(select 1 from public.massagem_reservas where data_atendimento=p_data and employee_id=p_employee) then raise exception 'Reserva existente'; end if;
update public.massagem_prioridades set recusou=true where data_atendimento=p_data and employee_id=p_employee;
return jsonb_build_object('ok',true);
elsif p_action='cancel' then
delete from public.massagem_reservas where data_atendimento=p_data and employee_id=p_employee;
return jsonb_build_object('ok',true);
elsif p_action='book' then
if pendentes and not pref and now() < (p_data::timestamp at time zone 'America/Sao_Paulo') then raise exception 'Periodo prioritario'; end if;
if p_slot is null or p_slot not between 0 and 15 then raise exception 'Horario invalido'; end if;
if now() >= ((p_data + time '09:00' + p_slot * interval '15 minutes') at time zone 'America/Sao_Paulo') then raise exception 'Horario encerrado'; end if;
insert into public.massagem_reservas(data_atendimento,slot,employee_id) values(p_data,p_slot,p_employee);
return jsonb_build_object('ok',true);
else raise exception 'Acao invalida'; end if;
end $function$;
