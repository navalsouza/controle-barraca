# Piloto de migração

Validação simulada: importação de histórico, vínculo de conta, primeiro envio, ativação automática, agendamento de alterações, segunda versão, restauração com backup local, desconexão e ausência de token persistido. Todos passaram.

A integração real continua desativada em `config.js`. Não use dados reais até confirmar o endereço HTTPS, cadastrar a origem OAuth, conferir o histórico, revisar a interface em navegador e validar em dois dispositivos. Os módulos de estoque e consolidação não estão integrados.

Não há gravação nas planilhas originais. O piloto não substitui o painel de produção.