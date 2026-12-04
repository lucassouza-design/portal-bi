# Padrão das tabelas do Portal

Tabelas de dados têm **busca, filtros e ordenação crescente/decrescente por coluna de dados**. Ações e caixas de seleção não são campos de ordenação. Valores e datas usam ordenação pelo tipo; para células mistas, use `data-ts-value` na célula para explicitar o valor de ordenação.

O componente padrão cobre tabelas administrativas e de RH, incluindo Gestão e a conferência de lotes. Telas com controles próprios podem usar `data-ts="off"` desde que cubram os três requisitos. Usuários e acessos usa controles próprios para busca, filtros de status e ordenação. Relatórios externos incorporados não são alterados por este componente.
