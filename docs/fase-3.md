# Fase 3 — operação

## Como o custo não é contado duas vezes

| Registro | O que faz | Cria despesa? |
|---|---|---|
| Apontamento de horas | Calcula o valor e apropria a talhão, atividade e máquina | Não |
| Pagamento | Junta as horas em aberto de um período | **Sim, uma única vez**, por talhão |
| Uso de máquina | Calcula combustível, manutenção, lubrificantes, peças, depreciação e operador | Não |
| Lançar depreciação | Depreciação pelo uso, na safra | Sim, e substitui a gerada antes |
| Compra de diesel, peças ou produto | Lançamento normal em Despesas | Sim |

- No mensalista, as horas valem zero; o salário informado no pagamento é rateado pelas horas de cada talhão.
- Despesas geradas por pagamento ou depreciação só mudam pela tela que as gerou.
- Enquanto houver horas com valor sem pagamento, o custo por saca aparece como parcial.
- O custo de uma atividade soma horas, uso de máquina e despesas ligadas a ela, **sem** as de mão de obra,
  combustível e depreciação, que já chegam pelos registros.

## Regras

- Um funcionário ou uma máquina não pode ter dois registros no mesmo período; turnos podem passar da meia-noite.
- Só uma diária é contada por dia.
- "Atrasada" é calculada pelo prazo. Concluir uma atividade lança as horas do responsável e o uso da máquina.
- Alertas de carência e reentrada são apenas avisos. O sistema não recomenda aplicações.
- O operador vê as próprias atividades, talhões e horas, sem valores. Precisa estar ligado a um funcionário.
- Salários, valores e custos exigem permissão de ver o financeiro.

## Fora desta fase

- Fotos, uso sem internet e distribuição de serviços pelo mapa (Fase 4).
- Notificações, alertas de custos elevados e relatórios (Fase 5).
- Folha de pagamento, eSocial e obrigações trabalhistas: o sistema não substitui nenhum deles.
- Um responsável por atividade; ajudantes lançam as próprias horas.
