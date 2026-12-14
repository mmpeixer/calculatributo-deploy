# CalculaTributo — backend para Hostly Deploys

**Candidato de implantação; repositório ainda não publicado.** Frontend separado no Cloudflare Pages. Nenhum contato comercial, dado de visitante ou segredo pertence a este repositório.

## Configuração proposta na Hostly

- Plano **Simple / Free**, um projeto. Não selecionar Custom/Pro nem VPS/trial.
- Repositório pretendido: `https://github.com/mmpeixer/calculatributo-deploy` (só existirá após autorização e criação).
- Branch: `main`; diretório raiz: `/`; Dockerfile: `Dockerfile`.
- Selecionar runtime Docker quando houver essa opção; não iniciar só o Node por autodetecção.
- Porta HTTP do contêiner: `3000` (ou `PORT` fornecido pela plataforma). Apenas o adaptador escuta externamente; Java em loopback 28080/28082.
- Endpoint de saúde: `/healthz`, status 200 somente quando ambos os motores estiverem disponíveis; startup grace recomendado de 180 s, se a plataforma permitir.
- Nenhum PostgreSQL/MySQL/Redis necessário: SQLite oficial imutável incluído na imagem durante o build.

Variáveis no painel, sem arquivo .env versionado:

| Variável | Valor |
|---|---|
| `EDGE_SECRET` | segredo aleatório exclusivo, 32–256 caracteres, cadastrado como variável criptografada; nunca no Git |
| `PUBLIC_ORIGIN` | `https://calculatributo.pages.dev` |
| `BACKEND_HOST` | hostname real atribuído pela Hostly, sem https://, caminho ou porta |
| `PORT` | `3000`, se o painel não fornecer automaticamente |

Não configurar segredo no build: só em runtime. O supervisor o materializa temporariamente com permissão 0600, retira seu valor do ambiente dos filhos e remove o arquivo no encerramento normal. Não imprime valores de variáveis. A imagem e a aplicação pertencem a UID 10001. O banco é legível e não gravável por esse usuário.

## O que o build faz

1. Usa imagens Node 24.13.0 e Temurin Java 25 por digest.
2. Obtém os commits oficiais fixados em upstream-lock.json. Só altera os dois POMs pelos patches documentados: Spring Retry 2.0.13 e OpenTelemetry 1.67.0. Falha se patch não aplicar ou outro arquivo rastreado mudar.
3. Gera SQLite pelas migrações oficiais e compila os JARs; confirma as dependências corrigidas nos artefatos. Não contém fórmulas próprias.
4. Instala o adaptador mínimo via npm ci e lockfile. Não inclui Astro, HTML comercial nem frontend.
5. Executa dois motores Java e um adaptador Node sob supervisor em um contêiner, com reinício limitado, health probes e encerramento dos filhos. Não exige Docker Compose, systemd, root ou Docker dentro do contêiner.

O build Docker usa `package -DskipTests` para não repetir toda a homologação durante cada deploy. **Só deve receber commits previamente homologados**. O mesmo script aceita `--verify` para executar as suítes oficiais fora do deploy; esse modo é utilizado na validação local. A presença de bibliotecas ARM ou de Dockerfile não prova execução na Hostly. O arquivo provenance.json da imagem registra commits/hashes/correções e se testes foram executados naquele build.

Não alterar main automaticamente com atualizações fiscais. Cada push na branch conectada dispara deploy segundo a Hostly. Manter atualização/candidatos em branch separada e só promover depois de testes e aprovação.

## Cloudflare

Frontend e URLs SEO continuam no Cloudflare. No Pages, configurar `BACKEND_ORIGIN` com a origem HTTPS real da Hostly e `EDGE_SECRET` com o mesmo segredo de runtime. Usar o proxy já homologado, com quatro rotas permitidas; o navegador não recebe o segredo. Nenhuma alteração de DNS/domínio próprio é necessária para usar os subdomínios gratuitos.

Manter INDEXABLE=false, contatos e métricas desativados durante homologação. Não fazer requisições artificiais de keep-alive para impedir o repouso do plano gratuito. A primeira consulta após o repouso pode exceder o timeout de 12 segundos do proxy; apresentar indisponibilidade/inicialização e permitir nova tentativa. Timeout de wake-up, período de graça e comportamento do health check precisam de teste real na Hostly.

## Limites e pendências conhecidas

A seleção pública de plano informa Free com até 4 GB de RAM e **0,5 vCPU**. O heap máximo de cada JVM é 640 MiB; Node adaptador 256 MiB e supervisor 128 MiB, além de memória nativa. Isso não garante caber na cota nem tempos aceitáveis em 0,5 vCPU: faltam medições na plataforma. O plano dorme após 15 minutos sem visitas. Não há garantia de disponibilidade contínua.

Docker anunciado como gratuito. Java 25 e três processos em um contêiner são a estratégia proposta, **não suporte específico confirmado pelo provedor**. Não há documentação pública localizada para limites de PIDs/disco/imagem/build ou grace period. Solicitar confirmação desses pontos se o painel não informar. Não contratar upgrade caso haja incompatibilidade.

Página comercial indica repositórios públicos; termos §6.5 mencionam acesso a privados, sem dizer qual plano. Não considerar privado disponível no Free sem confirmação. Este repositório foi limitado ao conteúdo publicável e aguarda autorização expressa para exposição.

Não é possível reproduzir a rede Docker interna do pacote Oracle dentro deste único sandbox: Java fica em loopback e só adaptador é exposto, mas não há firewall de egress por processo comprovado. Perfil offline/base local são preservados; isolamento total da Internet não foi homologado. A Hostly fornece HTTPS no ingresso; verificar configuração real antes de conectar o frontend.

Fontes consultadas em 13/12/2026:
- https://hostly.network/deploys
- https://hostly.network/deploys/new
- https://hostly.network/legal/products (§6)

Originais Receita Federal: links e commits em upstream-lock.json; licenças MIT em notices/. Código próprio deste adaptador/supervisor: direitos reservados ao titular do projeto; nenhuma licença adicional é concedida por este arquivo.
