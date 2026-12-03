# Fase 2 — custo por saca

## Como os números são calculados

Todas as contas estão em `packages/shared/src/custos.ts` e rodam no servidor.

| Indicador | Regra |
|---|---|
| Custo realizado | Despesas realizadas da safra, menos a parte da lavoura em formação ou recepa, mais a amortização de safras anteriores |
| Custo previsto | O mesmo, sobre as despesas lançadas como previstas. Nunca é somado ao realizado |
| Custo real por saca | Custo realizado ÷ sacas colhidas |
| Custo estimado por saca | Custo previsto ÷ sacas estimadas |
| Definitivo | Colheita concluída **e** safra encerrada. O resultado exige também não haver café por vender |
| Preço considerado | O informado na tela; sem ele, a média das vendas da safra. Cotação de mercado só na Fase 5 |
| Conversão da colheita | Sacas beneficiadas = quantidade ÷ rendimento |

Níveis: **efetivo** (desembolsos), **operacional total** (mais depreciação e trabalho do proprietário) e
**total** (mais remuneração do capital e da terra).

## Decisões que valem confirmar

1. Safra encerrada bloqueia custos e produção, mas **aceita vendas novas, pagamentos e anexos**, porque o café costuma ser vendido depois.
2. Venda à vista ou troca não pode passar do colhido; **entrega futura** pode.
3. Despesa e venda canceladas saem dos cálculos e continuam no banco e no histórico.
4. A amortização conta safras cadastradas anteriores, não anos de calendário.
5. O gerente precisa de liberação para ver o financeiro e de outra para lançar.

## Fora desta fase

- Rateio por horas, custo por atividade, mão de obra por hora e máquinas (Fase 3).
- Simulador de venda, alertas de custos elevados, cotações, relatórios e notificações (Fase 5).
- Armazenamento compatível com S3: os anexos ficam em disco.
