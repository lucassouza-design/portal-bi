# Definir senha inicial

A ação administrativa `admin_set_initial_password` é separada de `admin_save`.
Ela usa a autenticação e o HMAC que já existem no `portal-auth`. A única
mutação é `usuarios_portal.senha_hash` de uma conta ativa de colaborador.
A senha deve ter de 8 a 128 caracteres e não pode conter apenas números.
Não habilita troca obrigatória no próximo login, nem envia e-mail.

O código integral do `portal-auth` é mantido no Supabase. Aplique
`definir-senha-inicial.patch` sobre o `index.ts` da versão publicada, em
uma cópia local, sem expor credenciais. Se a versão publicada tiver mudado,
reconcilie e teste antes de publicar. Não altere as configurações de JWT,
origens, senhas existentes ou banco de dados nesta etapa.

Execute `node --test tests/definir-senha-inicial.test.mjs` a partir da raiz.
Publique o backend antes de liberar o botão pelo Pages. Verifique com
contas fictícias que colaboradores não podem definir senhas, que um
administrador pode fazê-lo e que os acessos dos usuários permanecem iguais.
