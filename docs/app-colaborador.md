# App do colaborador (PWA) — `/app/`

App mobile instalável do Portal MCPack, no mesmo formato do Bem-Estar da Renata. Fica em `https://portal.bi.mcpack.com.br/app/` (GitHub Pages, sem build).

## Liberação (fase de teste)
Só quem está em `portal_app_liberados` (hoje: Lucas, id 1, e Vânia, id 31) usa o app; os demais veem "App em teste" depois do login. Liberar alguém: `insert into portal_app_liberados (usuario_id) values (<id de usuarios_portal>);`. Liberar geral: trocar a ação `acesso` da `push-api` para sempre devolver `liberado: true`. A trava vale para a tela do app; as APIs continuam as mesmas do portal.

## Instalar
- **Android (Chrome):** abrir o link; o cartão "Instalar no celular" da tela de entrada tem o botão "Instalar aplicativo" (ou menu > Instalar aplicativo).
- **iPhone (Safari):** Compartilhar > Adicionar à Tela de Início.

## O que tem (v1)
| Aba | Fonte | Observação |
| --- | --- | --- |
| Login | `portal-auth` (`login`, `verify`) | Mesmo usuário do portal. Token em `localStorage` (`mcpack_app_token`), separado do portal desktop. |
| Início | `avisos-api` (`central`, `perfil_get`), `massagem-api` (`status`) | Parabéns de hoje, atalhos, minha massagem, avisos recentes. |
| Avisos | `avisos-api` (`central`) | Parabéns e documentos novos. "Lido" fica só no aparelho, por dia (igual ao sino do portal). Documentos: `rh-api` (`tipos`, `meus_documentos`, `documento_url`). |
| Serviços | `massagem-api` (`status`, `book`, `cancel`, `decline`) | Massagem nativa. Cada dashboard liberado ao usuário (`paginas` do login) vira um cartão e abre em tela cheia (iframe, como no portal). Serviço novo = cartão novo, sem aba nova. |
| Perfil | `avisos-api` (`apelido_salvar`) | Apelido, tema claro/escuro, idioma PT/ES/EN (também no login) e sair. |

Não tem: tela de ausências/férias do colaborador (hoje só o RH vê, via `ausencia_*`).

## Avisos push da massagem
- **Quem recebe:** 1º aviso ("Sua vez de agendar a massagem") para os prioritários (presentes na reunião de segunda) assim que a lista abre. 2º aviso ("Horários de massagem liberados") para todos os usuários ativos quando passam os 30 min de prioridade **ou** todos os prioritários já responderam; quem já reservou ou recusou não recebe o 2º. Tocar na notificação abre `#massagem`.
- **Ativar:** botão "Ativar avisos" na tela da Massagem e no Perfil (cada aparelho se inscreve). iPhone: só com o app instalado na Tela de Início e iOS 16.4+.
- **Backend:** Edge Function `push-api` (`chave`, `inscrever`, `cancelar`, `status`, `teste` só admin, `disparar` só service role), tabelas `portal_push_inscricoes` e `massagem_push_envios` (migration `20261202_portal_push.sql`), cron `massagem-push-disparar` (segundas, a cada minuto das 9h às 14h BRT, `* 12-17 * * 1` UTC) que envia cada etapa uma única vez por semana.
- **Secrets:** `VAPID_PUBLIC`, `VAPID_PRIVATE`, `VAPID_SUBJECT` na Edge Function.
- **Rollback:** `select cron.unschedule('massagem-push-disparar');` e arquivar a função; o app esconde o cartão se `chave` falhar.

## Arquivos
`app/index.html` (app inteiro), `manifest.webmanifest`, `sw.js` (cache só do casco; dados sempre da rede), ícones PNG (símbolo MCPack branco sobre #144387; gerados de `simbolo_mcpack_branco.png`). Logo vem de `../logo_mcpack_horizontal_branco.png`.

## Testar
1. Abrir `/app/` no celular, entrar com usuário e senha errados (mensagem de erro) e depois corretos.
2. Início mostra o apelido, avisos e a massagem; Serviços > Massagem reserva e cancela um horário.
3. Trocar idioma e tema no login e no Perfil; instalar e abrir pelo ícone (tela cheia).

## Rollback
Remover a pasta `app/` (o portal não depende dela). Usuários que instalaram ficam com ícone sem destino.
