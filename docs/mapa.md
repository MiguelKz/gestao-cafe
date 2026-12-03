# Fase 4 — mapa e aplicativo de campo

## Mapa

- Desenho de perímetro, talhões, estradas, carreadores, reservas, pastagens e outras áreas.
- Área (ha) e comprimento calculados pelo PostGIS sobre o elipsoide. Contorno que se cruza é recusado.
- Importa e exporta KML e GeoJSON. Furos de um polígono são preservados, mas não são desenhados na tela.
- A área informada do talhão só muda se o usuário escolher a desenhada. Safras já lançadas não mudam.
- Cores, nesta prioridade: atrasado, em andamento, programado, concluído, sem atividade, sempre com símbolo.
- Operador vê apenas os próprios talhões e o perímetro, sem custos.

## Imagem de satélite

O padrão é o mapa de ruas do OpenStreetMap, **sem satélite**. O servidor público do OpenStreetMap tem
[política de uso](https://operations.osmfoundation.org/policies/tiles/) para volume baixo: antes de vender o
sistema, contrate um provedor de mapas. Quem entrega os blocos do mapa fica sabendo a região consultada.

Para ligar o satélite, defina em `apps/web/.env.local` (e gere o build de novo):

```
NEXT_PUBLIC_MAPA_SATELITE_URL=https://.../{z}/{x}/{y}.jpg?key=...
NEXT_PUBLIC_MAPA_SATELITE_CREDITO=texto de crédito exigido pelo provedor
```

A chave vai para o navegador: restrinja-a ao seu domínio no painel do provedor.

Levantamento rápido em 03/12/2026, por busca na web. Os resultados divergem e **não foram confirmados nas
páginas oficiais**; confira preço e licença antes de escolher.

| Provedor | O que a busca indicou | Onde conferir |
|---|---|---|
| MapTiler | Plano gratuito só para uso não comercial; uso comercial exige plano pago | [preços](https://www.maptiler.com/cloud/pricing/), [termos](https://www.maptiler.com/terms/cloud/) |
| Mapbox | Cobrança por blocos pedidos, com franquia mensal gratuita (números divergentes) | [preços](https://mapbox.com/pricing) |
| Esri (ArcGIS Location Platform) | Franquia mensal e cobrança por blocos ou sessões; licença comercial da imagem precisa ser confirmada | [preços](https://location.arcgis.com/pricing/) |

## Aplicativo de campo (`/campo`)

- Instalável no celular e abre sem internet **depois de ter sido aberto uma vez conectado e logado**.
- Guarda no aparelho as atividades, talhões e máquinas da pessoa, sem valores.
- Registra início, impedimento, conclusão, horas e fotos; envia quando a conexão volta, em ordem.
- Cada envio tem um identificador: repetir não duplica.
- Envio recusado pelo servidor (por exemplo, atividade cancelada) fica visível, para tentar de novo ou descartar.
- Sair da conta apaga os dados baixados; o que não foi enviado fica guardado para a mesma pessoa.

### Limites

- Precisa de HTTPS fora do computador local; o modo offline só vale no build de produção.
- O envio acontece com o aplicativo aberto; não há envio em segundo plano.
- O mapa não funciona sem internet.
- Quem usa o mesmo aparelho e navegador pode, com conhecimento técnico, ler os dados guardados.
- A sessão vale 30 dias; passado isso, é preciso entrar de novo para enviar (nada é perdido).
- O administrador vê as atualizações no calendário e no mapa; avisos automáticos são da Fase 5.
