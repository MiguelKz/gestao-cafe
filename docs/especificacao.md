# Sistema de gestão para cafeicultura de arábica

## 0. Como trabalhar

Você vai construir um sistema web real, em português do Brasil, que será comercializado como SaaS para produtores de café arábica. Nada de telas estáticas: tudo com banco de dados persistente, autenticação, validação e cálculos feitos no backend.

**O produto responde a cinco perguntas:** quanto produzo, quanto gasto, quanto custa cada hectare, quanto custa cada saca e quanto sobra. Em caso de dúvida sobre prioridade, escolha o que responde melhor a elas.

Regras de trabalho:

1. Antes de escrever código, apresente o modelo de dados, a estrutura de pastas e o plano da Fase 1. Aponte contradições ou lacunas deste documento. Aguarde minha aprovação.
2. Entregue uma fase por vez (seção 10). Cada fase termina com o sistema rodando, testes passando e instruções para eu conferir. Aguarde aprovação antes da próxima.
3. Não deixe botões sem função, dados fixos no código nem "em breve" dentro do escopo da fase.
4. Se uma integração exigir chave paga, contrato ou licença, avise, implemente a interface com uma alternativa manual e não invente dados.
5. Ao encerrar cada fase, informe o que foi feito, o que ficou de fora e o que não foi testado.

## 1. Usuários e permissões

Público: produtores com pouca familiaridade com sistemas, e funcionários que usam o celular no campo, muitas vezes sem internet.

| Perfil | Pode | Não pode |
|---|---|---|
| Proprietário/Administrador | Tudo nas suas propriedades | Ver dados de outras contas |
| Gerente agrícola | Lavouras, atividades, equipe e relatórios operacionais, conforme permissão | Financeiro e salários, salvo se liberado |
| Tratorista/Operador | Seus talhões e atividades, status, horas, fotos, observações | Financeiro, salários, dados administrativos |

- Um usuário pode ter várias propriedades. Cada propriedade tem seus talhões, safras, funcionários, equipamentos, despesas e relatórios.
- Funcionário pode existir sem login. O acesso é criado por convite.
- O isolamento entre contas e as permissões são aplicados no backend, em toda consulta, e cobertos por testes.

## 2. Conceitos e regras de negócio

Estas definições valem para o sistema inteiro.

### 2.1 Unidades e produção
- Unidade padrão: **saca de 60 kg de café beneficiado**.
- A colheita também pode ser registrada em litros ou medidas (café da roça) e em sacas em coco, com **rendimento configurável** por lote ou safra para converter em sacas beneficiadas. Guardar o valor original e o convertido.
- Produção estimada e produção colhida são campos separados e nunca se misturam.

### 2.2 Safra
- O café é cultura perene e o arábica tem bienalidade. A safra tem período próprio (ex.: 2026/27) e os comparativos mostram também a média de 2 e de 4 safras.
- Lavoura em formação ou recepa não entra na área produtiva. Seu custo é acumulado à parte e pode ser amortizado nas safras seguintes, por número de anos configurável.
- Safra encerrada fica bloqueada. Correções exigem reabertura ou ajuste, com registro de quem, quando, valor anterior e motivo.

### 2.3 Custos sem duplicidade
- Cada gasto existe **uma única vez** como lançamento financeiro.
- Registros operacionais (horas, uso de máquina, produtos aplicados) servem para **apropriar** esse custo a talhões e atividades, sem criar um segundo gasto. Exemplos: o diesel comprado não é somado de novo ao registrar o consumo; o salário mensal não é somado de novo ao apontar horas.
- Custos que não saem do caixa (depreciação, trabalho do proprietário) são lançados em categoria própria e identificados como tal.
- Custos compartilhados são rateados entre talhões. Padrão: por área. Alternativas: por produção, por horas ou percentual manual.
- Cada custo é classificado como direto ou indireto, fixo ou variável, e previsto ou realizado.
- Apresentar três níveis, na linha das metodologias de custo agrícola usadas pela Conab:
  - **Custo operacional efetivo:** desembolsos.
  - **Custo operacional total:** efetivo mais depreciação.
  - **Custo total:** operacional total mais remuneração do capital e da terra, quando informados.
- O usuário pode incluir ou excluir categorias do cálculo, e a tela sempre mostra a metodologia aplicada.
- Valores monetários usam tipo decimal, nunca ponto flutuante.

### 2.4 Indicadores
| Indicador | Fórmula |
|---|---|
| Custo por hectare | custo da safra ÷ área produtiva |
| Produtividade | sacas colhidas ÷ área produtiva |
| Custo real por saca | custo acumulado da safra ÷ sacas colhidas |
| Custo estimado por saca | custo previsto da safra ÷ sacas estimadas |
| Resultado por saca | preço de venda considerado − custo por saca |
| Margem | resultado por saca ÷ preço de venda considerado × 100 |
| Preço de equilíbrio | custo da safra ÷ sacas |
| Produção de equilíbrio | custo da safra ÷ preço de venda considerado |
| Mão de obra por hora | horas × valor da hora + adicionais |

- Enquanto a colheita não for encerrada ou houver custos e receitas pendentes, o indicador aparece como **estimado ou parcial**, nunca como real ou definitivo.
- Divisão por zero e dados ausentes mostram "sem dados", nunca zero.
- Casos de teste: área de 30 ha, custo de R$ 180.000,00 e 1.200 sacas resultam em R$ 6.000,00/ha, R$ 150,00/saca e 40 sacas/ha. Funcionário a R$ 25,00/h por 6 h recebe R$ 150,00.

### 2.5 Três preços diferentes
Nunca confundir **cotação de referência** (mercado físico), **preço futuro** (bolsa) e **preço efetivamente negociado** pelo produtor. Toda tela que usa um preço diz qual é, a fonte e a data.

## 3. Módulos

### 3.1 Painel
Seletor de propriedade e safra.
- **Destaques no topo:** custo por saca, preço considerado, resultado estimado da safra e atividades atrasadas.
- **Demais indicadores:** áreas total e cafeeira, talhões, pés, funcionários, máquinas, produção estimada e colhida, produtividade, serviços pendentes e próximos, investimento total, custo por hectare, receita e resultado estimados.
- **Mercado:** café e dólar, com variação, fonte e horário.
- **Gráficos:** produtividade por safra e por hectare, evolução dos custos, custo × faturamento, cotação do café, produção por talhão e despesas por categoria.

### 3.2 Propriedades e talhões
- **Propriedade:** nome, proprietário, município, UF, coordenadas, área total, área cafeeira, pés, características e observações. Quantidade de talhões é calculada.
- **Talhão:** nome, código, área, variedade, pés, espaçamento entre linhas e entre plantas, ano de plantio (a idade é calculada), sistema de cultivo, irrigação, produção estimada, responsável e observações. Cada talhão tem histórico próprio de produtividade, serviços e custos.

### 3.3 Mapa
- Imagem de satélite, perímetro da fazenda, desenho e edição de talhões, estradas, carreadores, reservas, pastagens e outras áreas.
- Área calculada automaticamente em hectares. Importação e exportação de KML e GeoJSON.
- Se a área desenhada divergir da informada, mostrar as duas e deixar o usuário escolher qual vale.
- Ao clicar em um talhão: dados cadastrais, responsáveis, produtividade, produção estimada, pendências, histórico e custos acumulados.
- Cor pelo status, nesta ordem de prioridade: vermelho (atrasado), azul (em andamento), amarelo (programado), verde (concluído), cinza (sem atividade). Incluir legenda e não depender só da cor.
- Filtros por propriedade, talhão, funcionário, safra e atividade.
- Sugestão: MapLibre ou Leaflet com PostGIS. A imagem de satélite precisa de um provedor cuja licença permita uso comercial; compare opções e custos antes de escolher.

### 3.4 Responsabilidades e atividades
Uma única entidade de **atividade**, usada pelo calendário, pelo mapa e pelo painel do operador.
- **Responsabilidades:** um ou mais responsáveis fixos por talhão e responsáveis temporários por atividade, com histórico de atribuições e datas de início e fim.
- **Tipos:** pulverização, adubação, fertilizantes, herbicidas, pragas, doenças, roçagem, capina, poda, desbrota, análise e correção de solo, irrigação, colheita, manutenção de equipamentos e outros.
- **Campos:** nome, descrição, propriedade, talhão, tipo, data, horário, prazo, prioridade, responsável, máquina, produtos e quantidades, custo previsto e realizado, observações e status.
- **Status:** Pendente, Em andamento, Concluído, Impedido (com motivo) e Cancelado. "Atrasado" é calculado a partir do prazo, não é escolhido.
- **Defensivos:** registrar produto, dose, período de carência e intervalo de reentrada, e alertar sobre conflitos com a colheita. O sistema não recomenda aplicações; o manejo é definido pelo produtor e seu agrônomo.
- Visões diária, semanal e mensal, além do histórico.

### 3.5 Aplicativo de campo (PWA)
- Telas simples, botões grandes, poucos passos.
- O operador vê seus talhões e mapa, atividades programadas, pendentes e concluídas, máquina designada e horas trabalhadas.
- Ao concluir: data e hora, horas, máquina, hectares, produtos, observações e fotos.
- **Funciona sem internet**, guarda os registros no aparelho e sincroniza depois, mostrando o que ainda não foi enviado e tratando conflitos.
- O administrador é avisado das atualizações.

### 3.6 Funcionários e mão de obra
- Nome, função, tipo de contratação, valor por hora, diária, salário mensal, data de contratação e observações. Valores podem variar por equipamento ou serviço, com histórico de vigência.
- Apontamento: funcionário, máquina, data, início, fim, total de horas, valor, adicionais e total a pagar.
- Controle de horas, diárias, serviços, valores devidos e pagamentos.
- Produtividade por período: hectares, serviços, horas por atividade, talhões atendidos, pendências e custo. Comparar apenas serviços do mesmo tipo e mostrar as condições de execução.
- O sistema é um controle gerencial. Não substitui folha de pagamento, eSocial nem obrigações trabalhistas, e a tela deve dizer isso.

### 3.7 Máquinas e equipamentos
- Tratores, pulverizadores, roçadeiras, adubadoras, colheitadeiras, implementos, caminhões e outros.
- Nome, tipo, marca, modelo, ano, horímetro, consumo médio, manutenção por hora, valor de aquisição, valor residual, vida útil e última manutenção.
- Uso: data, operador, máquina e implemento, início, fim, horímetro inicial e final, talhão, área, combustível, atividade e observações.
- Custo por hora, hectare, atividade e safra, considerando combustível, lubrificantes, manutenção, peças, depreciação e operador, respeitando a seção 2.3.
- Manutenção preventiva por horas ou por data.

### 3.8 Despesas
- **Categorias:** fertilizantes, defensivos (fungicidas, herbicidas, inseticidas), pulverização, combustíveis, lubrificantes, peças, manutenção, mão de obra, terceiros, energia, irrigação, análise e correção de solo, colheita, transporte, beneficiamento, armazenamento e outros.
- **Campos:** descrição, categoria, valor, data da despesa, vencimento, data de pagamento, status, propriedade, talhão ou rateio, safra, quantidade, unidade, fornecedor, forma de pagamento, observações e anexos.
- Visões por propriedade, safra, talhão, hectare, atividade e categoria, com evolução no ano e comparação entre safras.

### 3.9 Vendas e financeiro
- **Venda:** data, comprador, safra, sacas, tipo ou qualidade, preço por saca, descontos, impostos, forma (à vista, entrega futura, troca por insumos), data de recebimento e anexos.
- Estoque de café por safra: colhido − vendido.
- Contas a pagar e a receber e fluxo de caixa.
- A receita da safra separa o realizado (sacas vendidas) do estimado (saldo × preço considerado).

### 3.10 Custo por saca (principal diferencial)
- Composição aberta, com possibilidade de chegar até cada lançamento.
- Comparação com a cotação e com o preço negociado: resultado por saca, margem, receita potencial e ponto de equilíbrio.
- Simulador de venda com preços editáveis (exemplos: R$ 1.000, 1.100, 1.200 e 1.300): receita, custo, resultado total, por hectare e por saca, e margem.
- Comparativo entre safras: custo por hectare e por saca, produção, receita, resultado e variação percentual.
- Alertas de eficiência: talhões, atividades, máquinas e serviços mais caros, alta de insumos e diferença entre previsto e realizado.

### 3.11 Safras e simulação
- **Safra:** ano, propriedade, talhões, área, variedade, pés, produtividade histórica, estimativa, colhido, início e fim da colheita e observações.
- **Cálculos:** produção por hectare e por pé, média histórica, estimado × realizado, variação percentual e acumulado.
- **Simulador da próxima safra:** área, produtividade, produção, custo por hectare, custos adicionais, preço esperado e sacas já vendidas (com seu preço). Mostrar investimento, custo por saca, receita, resultado, margem, equilíbrio e resultado por talhão, em cenários de produção baixa, média e alta.

### 3.12 Mercado do café e dólar
- **Café:** valor da saca de 60 kg, variação em reais e percentual, cotação anterior, máxima e mínima do período, e referência de futuros ICE quando disponível (com conversão de centavos de dólar por libra-peso).
- **Dólar:** valor, variação, anterior e histórico. A fonte do Banco Central é a **PTAX**, uma taxa de referência diária; rotule assim e não chame de tempo real.
- Gráficos de 7 dias, 30 dias, 6 e 12 meses.
- **Licença:** verifique os termos de cada fonte antes de integrar. Os indicadores CEPEA/ESALQ podem exigir autorização para uso comercial, e cotações ICE em tempo real costumam ser pagas.
- Use um adaptador por fonte, com cache e histórico no banco. Se a fonte falhar, mostre o último valor válido marcado como desatualizado. Sem fonte autorizada, permita lançamento manual identificado como tal. Nunca invente cotações.

### 3.13 Relatórios
Produção por safra; produtividade por hectare; talhão; custo por hectare; custo por saca; funcionários; horas; máquinas; despesas; financeiro da safra; lucro estimado; comparativo entre safras; atividades por tratorista; serviços por talhão.
- Exportação em PDF e Excel.
- Filtros por propriedade, talhão, safra, período, categoria, funcionário, máquina e atividade.
- Cada relatório informa os filtros, a metodologia e a data de geração.

### 3.14 Notificações
Atividades próximas e atrasadas, pulverizações, adubações, colheita, manutenções, pagamentos, contas a vencer, cotações e avisos da safra. Antecedência configurável. Primeiro dentro do sistema; deixar ponto de extensão para e-mail e WhatsApp.

## 4. Navegação

Menu lateral agrupado, filtrado pelo perfil:
- **Início:** Painel.
- **Fazenda:** Propriedades, Mapa, Talhões, Safras.
- **Operação:** Calendário, Funcionários, Responsabilidades, Máquinas.
- **Financeiro:** Despesas, Vendas e caixa, Custo por saca, Simulador.
- **Mercado:** Café, Dólar.
- **Relatórios** e **Configurações**.

## 5. Design

- Verde-escuro como cor principal, verde-folha como secundária, neutros e detalhes terrosos.
- Responsivo em computador, tablet e celular. Boa leitura sob sol forte.
- Linguagem do produtor, sem jargão contábil sem explicação. Cada indicador explica como é calculado.
- Cadastro inicial guiado: propriedade, talhões, safra e primeira despesa.
- Estados de carregamento, vazio e erro, com mensagens que dizem o que fazer.
- Formatos brasileiros: R$, dd/mm/aaaa, vírgula decimal, fuso da propriedade.

## 6. Tecnologia

- **Frontend:** Next.js, TypeScript, Tailwind CSS, Recharts.
- **Backend:** Node.js, TypeScript, Express, API REST.
- **Dados:** PostgreSQL (com PostGIS), Prisma, armazenamento de arquivos compatível com S3.
- Monorepo com tipos e esquemas Zod compartilhados, módulos independentes e ambiente local com Docker Compose.
- Use versões estáveis atuais e confirme compatibilidades antes de fixá-las.

## 7. Segurança e privacidade

- JWT de curta duração com renovação, em cookie httpOnly; senhas com bcrypt; recuperação de senha com link que expira.
- Validação com Zod, limite de requisições, proteção contra CSRF e validação de tipo e tamanho de uploads.
- Anexos acessíveis só por quem tem permissão.
- Registro de auditoria para lançamentos financeiros e permissões.
- LGPD: coletar o mínimo, permitir exportar e excluir dados, e tratar salários como dado restrito.
- Backup automático, com restauração testada.
- Segredos fora do repositório.

## 8. Dados de demonstração

Propriedade fictícia completa, com pelo menos 3 safras, talhões desenhados (ex.: Mundo Novo, Catuaí, Arara e Bourbon), equipe (ex.: João, Pedro e Carlos), atividades, despesas e vendas. Fica em conta separada, claramente marcada como DEMONSTRAÇÃO, nunca misturada a contas reais.

## 9. Qualidade

- Testes de unidade para todas as fórmulas e conversões, incluindo rateio, arredondamento e dados ausentes.
- Testes de integração para permissões e isolamento entre contas.
- Testes para não duplicar custos, atribuição de responsabilidades e controle de horas (incluindo turno que passa da meia-noite).
- Testes de ponta a ponta dos fluxos principais, inclusive uso sem internet.
- README com instalação, variáveis de ambiente e implantação.

## 10. Fases

| Fase | Conteúdo | Pronto quando |
|---|---|---|
| 1. Base | Contas, permissões, propriedades, talhões, safras | Dois usuários não enxergam dados um do outro |
| 2. Custo por saca | Despesas, anexos, rateio, produção, vendas, indicadores, painel básico | Os casos de teste da seção 2.4 batem na tela |
| 3. Operação | Atividades, calendário, funcionários, responsabilidades, horas, máquinas | Horas e uso de máquina apropriam custo sem duplicar |
| 4. Campo e mapa | Mapa, aplicativo de campo offline, fotos | Atividade concluída sem internet sincroniza depois |
| 5. Mercado e análise | Café, dólar, simuladores, relatórios, notificações | Relatórios exportam e cotações mostram fonte e data |

## 11. Fora do escopo agora

Inteligência artificial (previsão de produção, tendências, rentabilidade), clima e alertas meteorológicos, estoque de insumos e peças, gestão de fornecedores e veículos, rastreabilidade, integrações externas e rastreamento por GPS (que depende de equipamento compatível). Não construa agora; apenas evite decisões que impeçam essas expansões.
