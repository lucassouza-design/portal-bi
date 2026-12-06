# Controle de veículos

Portal Web: Gestão → Veículos (piloto). App: Serviços → Veículos. A API restringe o piloto aos cadastros internos autorizados: um gestor de frota e um motorista já vinculado. O motorista vê seus próprios detalhes e a situação operacional dos demais veículos, sem nomes, fotos, comprovantes ou tratativas de terceiros. Não é necessário conceder Gestão ADM nem mudar permissões legadas.

## Operação
- Disponibilidade por período (horário de Brasília). Reservas e bloqueios respeitam o intervalo configurável por veículo. O banco serializa conflitos por veículo. Bloquear um período ocupado retorna conflito, sem cancelar a reserva existente.
- Retirada e devolução vinculadas à reserva, com cinco fotos obrigatórias, km, marcador e opções de limpeza e nova avaria. Fotos adicionais são exigidas para as ocorrências indicadas.
- Avisos de atraso aparecem no módulo para o gestor e o próximo motorista, sem e-mail ou push. A retirada seguinte fica impedida enquanto a anterior estiver aberta.
- A página compara km e marcador, exibe ocorrências e registra tratativas. Comprovantes podem ser vinculados à reserva e entram no histórico de custos.
- O histórico antigo fica separado; não há exclusão ou conversão de registros antigos. Os campos de vínculo novos aceitam nulo para compatibilidade.
- Recuperação: reverter a versão web/app e a versão de gestao-api. Preservar a migração e os dados registrados.

## Ordem sugerida de publicação
1. Aplicar a migração do Supabase.
2. Publicar gestao-api preservando a verificação de sessão própria já configurada.
3. Com um colaborador de teste e um gestor autorizados, testar em veículo fictício antes de publicar ao grupo.
4. Publicar o portal e o app.

## Liberação depois da devolução
Quem utilizou o carro registra a entrega normalmente, com as fotos da vistoria. A nova devolução abre a fila para conferência de Lucas ou Ricardo; quem usou não confirma a própria entrega. Se a pessoa declarou sujeira, entra direto em **Aguardando limpeza**. Na conferência, a pessoa responsável pode liberar após marcar que está limpo, manter aguardando limpeza ou sinalizar outra pendência. A foto dessa conferência é opcional; Ricardo continua sem acesso às fotos de terceiros, e Lucas pode consultar a evidência. Até liberação, o carro não entra na busca de disponíveis nem pode iniciar uma nova retirada. Não há migração retroativa de vistorias anteriores.
## Abastecimento e investigação de ocorrências
O piloto tem Histórico da frota, com busca por motorista e placa e filtro de período. Traz até 400 reservas do último ano, com vistorias e fotos vinculadas, ocorrências, conferência e abastecimentos. Não dá acesso ao RH ou ao Financeiro, nem abre comprovantes financeiros de outros colaboradores para o motorista gestor da frota.

Para registrar abastecimento, abrir a reserva, escolher Do próprio bolso ou Cartão corporativo e anexar uma foto. Ferramenta de OCR opcional roda em iframe isolado no dispositivo, baixa apenas a biblioteca/dados de idioma e sugere posto, data, valor e litros quando detectados. Conferir sempre os campos; se a leitura não funcionar, preencher manualmente. Fotos de vistoria não passam por OCR.

Cartão corporativo não cria despesa para evitar duplicação com conciliação. Do próprio bolso pode gerar um único rascunho em Despesas, com o PDF/foto quando originado aqui como imagem JPEG. O Portal não submete, aprova ou paga. O estado visível indica situação do envio, não o andamento contábil dentro do Odoo. Se não houver integração ativa, o lançamento já salvo permanece pendente e pode ser reenviado. O identificador do abastecimento é usado para localizar um rascunho em reenvio. Não renomear o campo de referência da despesa enquanto a integração estiver pendente.

Antes de publicar, definir segredos de servidor FROTA_ODOO_URL, FROTA_ODOO_DB, FROTA_ODOO_USER, FROTA_ODOO_KEY, FROTA_ODOO_PRODUCT_ID e FROTA_ODOO_BRL_ID. Usar conta de integração dedicada da empresa correta, com leitura/criação em hr.expense e ir.attachment, sem permissão de aprovação/pagamento. Confirmar a categoria de combustível e a moeda BRL. Testar foto e galeria no iPhone, um caso cartão e um caso reembolso em ambiente de teste do Odoo, inclusive reenvio e acessos do histórico por perfil. Não incluir credenciais no GitHub ou no app.
