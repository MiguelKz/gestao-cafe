'use client';
import { SITUACOES_MAPA, type Geometria, type SituacaoMapa, type TipoArea } from '@cafe/shared';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';

export interface AreaNoMapa {
  id: string;
  tipo: TipoArea;
  nome: string;
  talhaoId: string | null;
  geometria: Geometria;
}
/** Pontos [latitude, longitude] sendo desenhados ou editados. */
export interface Desenho {
  pontos: [number, number][];
  linha: boolean;
  selecionado: number | null;
}

// Satélite só com um provedor que o dono do sistema contratou; sem ele, mapa de ruas.
const SATELITE = process.env.NEXT_PUBLIC_MAPA_SATELITE_URL;
const CREDITO_SATELITE = process.env.NEXT_PUBLIC_MAPA_SATELITE_CREDITO ?? '';
const RUAS = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

const ESTILOS: Record<Exclude<TipoArea, 'TALHAO'>, L.PathOptions> = {
  PERIMETRO: { color: '#2e1c12', weight: 3, fill: false },
  RESERVA: { color: '#14532d', weight: 1, fillColor: '#14532d', fillOpacity: 0.3, dashArray: '4' },
  PASTAGEM: { color: '#7c6a1e', weight: 1, fillColor: '#b9a53a', fillOpacity: 0.25 },
  ESTRADA: { color: '#5b4636', weight: 4 },
  CARREADOR: { color: '#8a5a3b', weight: 2, dashArray: '6' },
  OUTRA: { color: '#4b5563', weight: 1, fillOpacity: 0.15 },
};

export const paraLatLng = (p: readonly [number, number][]) => p.map(([lon, lat]) => [lat, lon] as [number, number]);

export default function Mapa({ areas, situacoes, apagados, selecionada, desenho, centro, aoSelecionar, aoDesenhar }: {
  areas: AreaNoMapa[];
  situacoes: Record<string, { situacao: SituacaoMapa; rotulo: string }>;
  apagados: Set<string>;
  selecionada: string | null;
  desenho: Desenho | null;
  centro: [number, number] | null;
  aoSelecionar: (area: AreaNoMapa) => void;
  aoDesenhar: (d: Desenho) => void;
}) {
  const elemento = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);
  const camadas = useRef<L.LayerGroup | null>(null);
  const rascunho = useRef<L.LayerGroup | null>(null);
  const enquadrado = useRef(false);
  // O manipulador de clique do mapa precisa sempre do desenho atual.
  const atual = useRef({ desenho, aoDesenhar });
  atual.current = { desenho, aoDesenhar };

  useEffect(() => {
    const m = L.map(elemento.current!, { doubleClickZoom: false }).setView([-15.8, -47.9], 4);
    const ruas = L.tileLayer(RUAS, { maxZoom: 19, attribution: '© colaboradores do OpenStreetMap' });
    if (SATELITE) {
      const satelite = L.tileLayer(SATELITE, { maxZoom: 20, attribution: CREDITO_SATELITE }).addTo(m);
      L.control.layers({ Satélite: satelite, Ruas: ruas }).addTo(m);
    } else {
      ruas.addTo(m);
    }
    camadas.current = L.layerGroup().addTo(m);
    rascunho.current = L.layerGroup().addTo(m);
    m.on('click', (e: L.LeafletMouseEvent) => {
      const { desenho: d, aoDesenhar: avisar } = atual.current;
      if (d) avisar({ ...d, pontos: [...d.pontos, [e.latlng.lat, e.latlng.lng]], selecionado: null });
    });
    mapa.current = m;
    return () => {
      m.remove();
      mapa.current = null;
      enquadrado.current = false;
    };
  }, []);

  useEffect(() => {
    const grupo = camadas.current!;
    grupo.clearLayers();
    // Perímetro por baixo, talhões por cima.
    const ordem = [...areas].sort((a, b) => Number(a.tipo === 'TALHAO') - Number(b.tipo === 'TALHAO'));
    for (const area of ordem) {
      const s = area.talhaoId ? situacoes[area.talhaoId] : undefined;
      const apagado = !!area.talhaoId && apagados.has(area.talhaoId);
      const estilo: L.PathOptions =
        area.tipo === 'TALHAO'
          ? {
              color: selecionada === area.id ? '#000' : '#fff',
              weight: selecionada === area.id ? 4 : 2,
              fillColor: SITUACOES_MAPA[s?.situacao ?? 'SEM_ATIVIDADE'].cor,
              fillOpacity: apagado ? 0.12 : 0.65,
            }
          : ESTILOS[area.tipo];
      const camada =
        area.geometria.type === 'LineString'
          ? L.polyline(paraLatLng(area.geometria.coordinates), estilo)
          : L.polygon(area.geometria.coordinates.map(paraLatLng), { ...estilo, interactive: area.tipo !== 'PERIMETRO' });
      camada.on('click', (e) => {
        if (atual.current.desenho) return;
        L.DomEvent.stopPropagation(e);
        aoSelecionar(area);
      });
      if (area.tipo === 'TALHAO' && s) {
        // textContent: o nome vem do usuário e não pode virar HTML.
        const texto = document.createElement('span');
        texto.textContent = `${SITUACOES_MAPA[s.situacao].sinal} ${s.rotulo}`;
        camada.bindTooltip(texto, { permanent: true, direction: 'center' });
      } else if (area.tipo !== 'PERIMETRO') {
        const texto = document.createElement('span');
        texto.textContent = area.nome;
        camada.bindTooltip(texto);
      }
      camada.addTo(grupo);
    }
    if (!enquadrado.current && mapa.current) {
      const pontos = areas.flatMap((a) =>
        a.geometria.type === 'LineString' ? paraLatLng(a.geometria.coordinates) : paraLatLng(a.geometria.coordinates[0]!),
      );
      if (pontos.length) mapa.current.fitBounds(L.latLngBounds(pontos), { padding: [24, 24], animate: false });
      else if (centro) mapa.current.setView(centro, 15);
      enquadrado.current = !!(pontos.length || centro);
    }
  }, [areas, situacoes, apagados, selecionada, centro, aoSelecionar]);

  useEffect(() => {
    const grupo = rascunho.current!;
    grupo.clearLayers();
    mapa.current!.getContainer().style.cursor = desenho ? 'crosshair' : '';
    if (!desenho) return;
    const { pontos, linha, selecionado } = desenho;
    const estilo = { color: '#111', weight: 2, dashArray: '5', interactive: false };
    (linha ? L.polyline(pontos, estilo) : L.polygon(pontos, estilo)).addTo(grupo);
    const icone = (classe: string) => L.divIcon({ className: '', html: `<span class="${classe}"></span>`, iconSize: [24, 24] });
    pontos.forEach((p, i) => {
      const marcador = L.marker(p, {
        draggable: true,
        title: `Ponto ${i + 1}`,
        icon: icone(`block size-6 rounded-full border-4 ${i === selecionado ? 'border-red-600' : 'border-black'} bg-white`),
      });
      marcador.on('click', () => aoDesenhar({ ...desenho, selecionado: i }));
      marcador.on('dragend', () => {
        const { lat, lng } = marcador.getLatLng();
        aoDesenhar({ ...desenho, selecionado: i, pontos: pontos.map((x, j) => (j === i ? [lat, lng] : x)) });
      });
      marcador.addTo(grupo);
      // Ponto intermediário: tocar insere um vértice no meio do lado.
      const proximo = pontos[i + 1] ?? (!linha && pontos.length > 2 ? pontos[0] : undefined);
      if (!proximo) return;
      const meio: [number, number] = [(p[0] + proximo[0]) / 2, (p[1] + proximo[1]) / 2];
      L.marker(meio, { title: 'Inserir ponto', icon: icone('m-1.5 block size-3 rounded-full border-2 border-black bg-yellow-300') })
        .on('click', () => aoDesenhar({ ...desenho, selecionado: i + 1, pontos: [...pontos.slice(0, i + 1), meio, ...pontos.slice(i + 1)] }))
        .addTo(grupo);
    });
  }, [desenho, aoDesenhar]);

  return <div ref={elemento} className="isolate h-[60vh] min-h-80 w-full rounded-lg border border-linha" aria-label="Mapa da propriedade" role="application" />;
}
