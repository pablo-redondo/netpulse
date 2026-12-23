'use client';

/**
 * Lo que parpadea sin parar tiene que poder pararse, también quien no ha
 * tocado los ajustes del sistema. Igual que el tema: los dos textos van en el
 * HTML y el CSS enseña el que toca.
 */
export function LedToggle() {
  const toggle = () => {
    const root = document.documentElement;
    const next = root.dataset.leds === 'off' ? 'on' : 'off';
    root.dataset.leds = next;
    try {
      localStorage.setItem('netpulse-leds', next);
    } catch {
      // Almacenamiento bloqueado: el cambio vale para esta visita.
    }
  };

  return (
    <button type="button" onClick={toggle} className="led-toggle">
      <span className="when-on">Parar los LED</span>
      <span className="when-off">Hacer parpadear los LED</span>
    </button>
  );
}
