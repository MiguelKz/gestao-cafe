/** Marca e ilustrações próprias (SVG), sem imagens externas. */

export function Grao({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={className}>
      <g transform="rotate(38 16 16)">
        <ellipse cx="16" cy="16" rx="9.5" ry="13" fill="#c98f5c" />
        <path d="M16 3.5C11 9 21 14.5 16 20s2 8 0 9" fill="none" stroke="#4a2e1f" strokeWidth="2.2" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function Marca() {
  return (
    <span className="flex items-center gap-2">
      <Grao className="size-8" />
      <span className="font-titulo text-xl font-bold">Gestão do Café</span>
    </span>
  );
}

/** Morros com ruas de café ao amanhecer. Decorativa. */
export function Paisagem({ className = '' }: { className?: string }) {
  const rua = (y: number, deslocamento: number, raio: number, cor: string) =>
    Array.from({ length: 26 }, (_, i) => {
      const x = i * 34 + deslocamento;
      return <circle key={`${y}-${i}`} cx={x} cy={y + Math.sin(x / 130) * 18} r={raio} fill={cor} />;
    });
  return (
    <svg viewBox="0 0 800 500" preserveAspectRatio="xMidYMax slice" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id="ceu" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f3d9a4" />
          <stop offset="1" stopColor="#f9efd9" />
        </linearGradient>
      </defs>
      <rect width="800" height="500" fill="url(#ceu)" />
      <circle cx="480" cy="140" r="52" fill="#e9b949" />
      <path d="M0 270Q150 170 330 245T800 205V500H0Z" fill="#a9bd8f" />
      <path d="M0 320Q220 230 430 305T800 285V500H0Z" fill="#6f9457" />
      <path d="M0 360Q200 305 410 355T800 335V500H0Z" fill="#2f6040" />
      {rua(380, 0, 11, '#4c8c3f')}
      {rua(415, 17, 14, '#3d7a38')}
      {rua(458, 4, 18, '#1d4a33')}
      {rua(500, 20, 22, '#12301f')}
      {rua(412, 51, 3, '#a8322d')}
      {rua(455, 72, 4, '#a8322d')}
    </svg>
  );
}
