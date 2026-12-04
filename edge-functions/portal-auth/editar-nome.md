# Editar o nome em Usuários e acessos

A ação `admin_set_name` exige uma sessão administrativa válida e grava somente `usuarios_portal.nome`. Limpar o campo remove o nome do Portal; se houver vínculo, a lista exibe o nome do Odoo. Não altera login, senha, permissões ou dados do Odoo.

Aplicar `editar-nome.patch` ao `index.ts` da versão ativa do `portal-auth`. Preservar as opções de deploy da função. Publicar e validar a função antes de liberar a interface.
