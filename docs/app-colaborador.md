# App do colaborador (PWA) — `/app/`

App mobile instalável do Portal MCPack, no mesmo formato do Bem-Estar da Renata. Fica em `https://portal.bi.mcpack.com.br/app/` (GitHub Pages, sem build).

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

Não tem: notificação push (fica para a v2), tela de ausências/férias do colaborador (hoje só o RH vê, via `ausencia_*`).

## Arquivos
`app/index.html` (app inteiro), `manifest.webmanifest`, `sw.js` (cache só do casco; dados sempre da rede), ícones PNG (símbolo MCPack branco sobre #144387; gerados de `simbolo_mcpack_branco.png`). Logo vem de `../logo_mcpack_horizontal_branco.png`.

## Testar
1. Abrir `/app/` no celular, entrar com usuário e senha errados (mensagem de erro) e depois corretos.
2. Início mostra o apelido, avisos e a massagem; Serviços > Massagem reserva e cancela um horário.
3. Trocar idioma e tema no login e no Perfil; instalar e abrir pelo ícone (tela cheia).

## Rollback
Remover a pasta `app/` (o portal não depende dela). Usuários que instalaram ficam com ícone sem destino.
