'use client';

/**
 * El tema vive en `data-theme` y localStorage; el script del layout lo aplica
 * antes del primer pintado. Sin elección guardada manda el sistema. Los dos
 * iconos van siempre en el HTML y el CSS enseña el que toca: así el servidor
 * no tiene que adivinar nada.
 */
export function ThemeToggle() {
  const toggle = () => {
    const root = document.documentElement;
    const dark = root.dataset.theme
      ? root.dataset.theme === 'dark'
      : window.matchMedia('(prefers-color-scheme: dark)').matches;
    const next = dark ? 'light' : 'dark';
    root.dataset.theme = next;
    try {
      localStorage.setItem('netpulse-theme', next);
    } catch {
      // Almacenamiento bloqueado: el cambio vale para esta visita.
    }
  };

  return (
    <button type="button" onClick={toggle} className="theme-toggle icon-button" aria-label="Cambiar entre tema claro y oscuro">
      <svg viewBox="0 0 20 20" aria-hidden className="icon-moon">
        <path d="M16.5 12.2A7 7 0 0 1 7.8 3.5a7 7 0 1 0 8.7 8.7Z" />
      </svg>
      <svg viewBox="0 0 20 20" aria-hidden className="icon-sun">
        <circle cx="10" cy="10" r="3.6" />
        <path d="M10 1.5v2.4M10 16.1v2.4M1.5 10h2.4M16.1 10h2.4M4 4l1.7 1.7M14.3 14.3 16 16M4 16l1.7-1.7M14.3 5.7 16 4" />
      </svg>
    </button>
  );
}
