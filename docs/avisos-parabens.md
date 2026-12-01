# Popups de parabéns do portal

Popup em vidro (liquid glass) que o colaborador vê **uma vez**, no dia do aniversário e no dia do aniversário de empresa (1 ano ou mais).

## Como funciona
1. Depois do login, o portal chama a Edge Function `avisos-api` (`aviso_hoje`).
2. A função usa o JWT da `portal-auth`, acha o funcionário (`usuarios_portal.odoo_employee_id`) e compara o dia de hoje (fuso America/Sao_Paulo) com:
   - `pessoas_dados_pessoais.aniversario_dia` e `aniversario_mes` (aniversário);
   - `odoo_hr_employee.data_admissao` (tempo de empresa, anos >= 1).
3. Se já existe linha em `portal_avisos_vistos` para o usuário, o tipo e o dia, o aviso não volta.
4. Ao fechar o popup, o portal chama `aviso_visto` e grava a linha.

## Tabela `portal_avisos_vistos`
| Coluna | O que guarda |
| --- | --- |
| usuario_id | `usuarios_portal.id` de quem viu |
| tipo | `aniversario` ou `tempo_empresa` |
| referencia | dia do aviso (America/Sao_Paulo) |
| visto_em | quando fechou o popup |

Chave primária: (usuario_id, tipo, referencia). RLS ligado, sem policies; acesso só pela função (service_role). SQL em `supabase/migrations/20261201_portal_avisos_vistos.sql`.

## Visual
- Tempo de empresa: anel com os anos, título "Gente que faz a diferença. 💪", texto por marco (1, 5, 10, 15, 20 anos), linha de marcos (Chegou, Aprendiz, Veterano, Década de ouro, Sócio da história, Lenda MCPack) e fogos de artifício.
- Aniversário: balões caindo; clicar estoura com confete.
- Respeita `prefers-reduced-motion` (sem animação) e o tema claro/escuro.

## Testar sem gravar (só administrador)
Abra o portal com `#aviso=empresa:3` (anos opcionais) ou `#aviso=aniversario` na URL. O popup aparece e **não** grava em `portal_avisos_vistos`.

## Rollback
Reverter o PR e, se quiser, `drop table public.portal_avisos_vistos;` e remover a função `avisos-api`.

## Central de avisos (sino) — etapa 1

- Sino na barra superior de todas as telas do portal; o número vermelho conta os avisos novos. Painel em vidro.
- Fonte: `avisos-api`, action `central` (nenhuma tabela nova nesta etapa).
  - Colaborador ("Novidades"): parabéns de hoje (aniversário / tempo de empresa; "novo" = ainda não visto, via `portal_avisos_vistos`) e documentos publicados ainda não abertos (`rh_documentos.visto_em is null`). Botão "Rever" reabre o popup sem gravar.
  - RH ("Para fazer", só quem tem a área `rh_pessoas`): aniversários e tempo de empresa de hoje, amanhã e em 2 dias. Botão "Gerar arte" abre a Central de Artes.
- "Marcar tudo como lido" e cliques guardam o lido só no navegador (localStorage, por dia).
- Fica para as próximas etapas: folgas/férias (ainda sem fonte de dados), lembretes do RH, tela "quem recebe".

## Folgas e férias (etapa 2)

- Tabela `portal_ausencias` (migration `20261201_portal_ausencias.sql`): uma linha por período de folga (day off) ou férias, cadastrada pelo RH. Cancelar só marca `cancelada`.
- Tela **Área do RH > Folgas e férias** (área `rh_pessoas`): tipo, pessoa, início, fim e observação; lista e cancela. Não aceita período sobreposto para a mesma pessoa.
- `avisos-api`: `ausencia_listar`, `ausencia_criar`, `ausencia_cancelar` (só `rh_pessoas`). A action `central` inclui, para o RH, quem entra de folga/férias hoje, amanhã e em 2 dias ("avisar a equipe").

## Apelido ("Como você quer ser chamado?")

- Coluna `usuarios_portal.apelido` (migration `20261201_usuarios_portal_apelido.sql`). Nulo = primeiro nome do cadastro; o nome oficial não muda.
- No primeiro acesso aparece a pergunta (em vidro); "Agora não" adia por 7 dias. Para mudar depois, clique no nome no canto inferior do menu.
- O apelido vira o nome do menu, a saudação "Olá" e o nome nos popups de parabéns (`avisos-api`: `perfil_get`, `apelido_salvar`).
- O sino só aparece quando há avisos; "Marcar tudo como lido" só aparece quando há aviso novo.

## Telas do RH (modelo A)

Sem tabela nova. Só layout, a lógica de cada tela continua a mesma.
- Central de Artes: modelos em cartões com miniatura (passo 1) e "Quem e quando" (passo 2).
- Consolidado: cartões de resumo por tipo (publicados e % que já viram) acima da tabela.
- Documentos: passos (enviar, conferir, publicar) e área para arrastar o PDF.
- Folgas e férias: calendário do mês com barras e cadastro ao lado.
- Pessoas: resumo no topo e alternância Lista / Cartões (a escolha fica salva no navegador).
