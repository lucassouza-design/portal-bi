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