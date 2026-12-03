# Fase 5 — mercado, análise, relatórios e avisos

## Cotações

| Cotação | Como chega | Observação |
|---|---|---|
| Dólar | Automática: Banco Central, SGS série 1 (PTAX venda) | Diária, não é tempo real. Consultada no máximo a cada 6 h |
| Café físico | Lançada à mão, ou por provedor contratado | Sem fonte automática padrão |
| Café futuro (ICE) | Lançada à mão, em centavos de US$ por libra | Convertida para R$/saca pela PTAX |

- Nenhum valor é inventado. Sem dado, a tela mostra "sem dados"; valor com mais de 4 dias aparece como desatualizado.
- Lançamento manual vale só para a propriedade e fica identificado.
- **CEPEA/ESALQ:** não foi integrado. As páginas indicam a licença CC BY-NC 4.0, que restringe o uso comercial.
  Antes de vender o sistema, consulte o CEPEA sobre autorização ou contrate um provedor.
- Confira também os termos de uso dos dados do Banco Central.
- Provedor de café: `COTACAO_CAFE_URL` deve responder `[{ "data": "AAAA-MM-DD", "valor": 0.00 }]`, em R$ por saca;
  `COTACAO_CAFE_TOKEN` vai como `Authorization: Bearer`, e `COTACAO_CAFE_FONTE` é o nome mostrado na tela.

## Simuladores

- **Venda:** o já vendido mantém o preço real; o restante usa cada preço do cenário.
- **Próxima safra:** lucro bruto = receita − (área × custo por hectare + custos adicionais), em três cenários.
  Os cenários não são gravados.

## Relatórios

14 relatórios em tela, PDF e Excel, cada um com os filtros aplicados, a metodologia e a data de geração.
Usam os mesmos cálculos das telas. Valores respeitam as permissões de quem gera.

## Avisos

Calculados na hora; só o "lido" é guardado. Não há envio por e-mail nem WhatsApp: o tipo `CanalDeAviso`
em `apps/api/src/modules/notificacoes.ts` marca onde ligar.

## O que a especificação pede e ainda falta

- Exportação e exclusão de dados pessoais (LGPD) e confirmação de e-mail no cadastro.
- Backup automático com restauração testada, implantação com HTTPS e armazenamento compatível com S3.
- Testes de ponta a ponta automatizados.
- Envio de avisos por e-mail e WhatsApp.
- Itens fora do escopo: inteligência artificial, clima, estoque, fornecedores, rastreabilidade e GPS.
