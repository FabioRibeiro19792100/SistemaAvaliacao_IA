# Sistema de Avaliação — Maratona IA 2026

Sistema independente para importação de inscrições, gestão de pareceristas, atribuições, avaliação, resultados e auditoria da Maratona IA — Academia LED Globo.

## Execução local

Sirva esta pasta por HTTP e abra `avaliacao.html`. Por exemplo:

```bash
python3 -m http.server 5174
```

## Supabase

O schema exclusivo está em `supabase/schema.sql`. As evoluções complementares estão em `supabase/migrations/`.

As planilhas de inscrições são entradas locais e não devem ser versionadas.

## Imersão 2026

A opção Imersão em `avaliacao.html` abre `imersao-admin.html`.
Controle, Pessoas, Respostas e Estatísticas usam a mesma folha de estilo
do painel do Workshop. Em Controle, a organização confere os cinco trios e
confirma a composição para liberar o link comum aos 15 finalistas. Cada pessoa
escolhe seu nome, confirma o ano de nascimento cadastrado no Workshop e acessa
as entregas do próprio trio. O painel registra quem enviou cada entrega.
O botão “Simular identificação” abre uma prévia autenticada com o ano fictício
2000. Os links dos pareceristas usam a tela de avaliação do sistema.
A área exige a
função `/api/imersao`, então o servidor HTTP estático não atende ao fluxo de
envio e banca. Para homologar o fluxo, use o ambiente Node da Vercel com as
variáveis do projeto.

- Aplicar a migração `20261210121932_add_imersao_2026.sql`, que adiciona uma
  tabela exclusiva e o bucket privado `imersao-2026`.
- Configurar `SUPABASE_URL`, `SUPABASE_SECRET_KEY` (ou
  `SUPABASE_SERVICE_ROLE_KEY`), `SYSTEM_ADMIN_PASSWORD`
  e `IMERSAO_SESSION_SECRET` (pelo menos 32 caracteres aleatórios).
- Configurar `IMERSAO_RESULTS_PASSWORD` com uma senha própria para
  `avaliacao.html?etapa=resultado-final&consulta=1`. Esse acesso exibe
  somente os resultados oficiais da Imersão em modo de consulta.
  Manter as credenciais somente no servidor.
- Usar `IMERSAO_ENVIRONMENT=homolog` no ensaio e `producao` na publicação.
  Quando a seleção oficial estiver em outro ambiente da mesma base, configurar
  `IMERSAO_ROSTER_ENVIRONMENT` para essa leitura. As entregas, fichas e links
  da Imersão continuam vinculados ao ambiente definido em `IMERSAO_ENVIRONMENT`.
- Definir `IMERSAO_PRESENTATION_ENABLED=true` para reativar a etapa
  Apresentação final. A etapa fica oculta por padrão e os envios já registrados
  continuam armazenados.
- A variável opcional `IMERSAO_PROPOSTA_TRIOS` preenche a composição para
  revisão no painel autenticado. Os IDs de cada trio são separados por vírgula
  e os trios são separados por ponto e vírgula.
- No controle da Imersão, carregar os finalistas, conferir a composição
  proposta e salvar os trios. Cadastrar os seis pareceristas e os materiais
  autorizados de cada missão antes de distribuir os links individuais.
- Ensaiar o envio de um vídeo vertical não listado pelo YouTube e a
  reprodução em celulares. Os temas e materiais ficam visíveis a partir
  da abertura de cada missão, às 10h30 de Brasília. Confirmar
  a regra da ficha, a média simples das seis fichas e o desempate com a Globo
  antes de abrir a banca. O encerramento fica disponível após as 30 fichas.
