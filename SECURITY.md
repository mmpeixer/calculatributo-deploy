# Segurança do backend de implantação

Não versionar segredos, .env real, chaves, consultas fiscais, logs de visitantes, backups, relatórios internos nem código de outros projetos. O repositório deve conter apenas os arquivos listados em PUBLICATION-MANIFEST.json.

Motores obtidos de commits oficiais fixados e modificados somente nos POMs para correções Spring Retry 2.0.13 e OpenTelemetry 1.67.0. Preservar notices e provenance. Banco SQLite oficial gerado durante build e usado somente leitura. Nunca criar fórmulas próprias ou substituir fixtures para encobrir divergência fiscal.

Adaptador preserva validações, estados fiscais em HTTP 200, limites, fila, rate limit, autenticação de borda, SQL parametrizado, tamanho de resposta e cabeçalhos seguros. Só a porta do Node fica pública; motores e gestão em loopback, Swagger desativado nesta variante. Health público retorna apenas ready/starting; /internal continua restrito.

O segredo fica nas variáveis criptografadas Hostly e no secret Pages; nenhuma compilação o exige. Não incluir seu valor no histórico Git, build args, logs ou frontend. Trocar o segredo se houver exposição. O processo roda sem root; o arquivo de banco não pode ser alterado pelo usuário de runtime.

Sem Docker executável local, não houve validação de imagem Linux nem sandbox gVisor real. O suporte a Java 25/múltiplos processos/grace period permanece condicionado à confirmação e implantação de homologação. Não há prova de bloqueio total de egress; a separação por processo não equivale às redes internas Docker do pacote Oracle. Não ignorar esse limite no relatório de produção.

Updates somente após testes; Hostly publica a cada push da branch conectada. Não ativar atualização tributária automática nessa branch. Rollback deve usar commit anterior homologado com seu banco/motores correspondentes, nunca uma versão vulnerável antiga. Manter backup privado fora deste repositório público.
