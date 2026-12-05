/** Grão de café e o nome. A cor do texto vem de quem usa. */
export function Marca() {
  return (
    <span className="flex items-center gap-2">
      <svg viewBox="0 0 32 32" aria-hidden="true" className="size-7">
        <g transform="rotate(38 16 16)">
          <ellipse cx="16" cy="16" rx="9.5" ry="13" fill="#c98f55" />
          <path d="M16 3.5C11 9 21 14.5 16 20s2 8 0 9" fill="none" stroke="#2e1c12" strokeWidth="2.2" strokeLinecap="round" />
        </g>
      </svg>
      <span className="font-titulo text-2xl font-bold uppercase tracking-wide">Gestão do Café</span>
    </span>
  );
}
