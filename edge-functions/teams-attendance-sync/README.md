# Massagem: presença individual no Autocuidado

Este patch para `teams-attendance-sync` (verificado sobre a versão 8) dá entrada na lista de prioridade só a colaboradores identificados com pelo menos **600 segundos** registrados no relatório principal do Teams. O total já inclui reconexões registradas naquele relatório. Duração ausente, não numérica ou inferior a 600 não conta. Mantém o filtro anterior que escolhe o relatório principal e a correspondência de colaboradores.

Os dez minutos valem só para a prioridade. Depois que os prioritários responderem, ou ao terminar a janela atual de até 30 minutos, os demais podem agendar as vagas restantes. Horários, reuniões, reservas e importações anteriores não mudam. O importador atual exige ao menos um elegível identificado para abrir uma nova agenda; se a semana vier com zero elegíveis, não há abertura automática por este patch.

Validação local: `node --test tests/massagem-presenca-minima.test.mjs`. Antes de implantar, revalidar a versão publicada e aplicar o patch a uma cópia do código no Supabase, sem alterar as configurações da função. Mesclar este PR não publica a Edge Function. Não reimportar semanas já abertas sem autorização.
