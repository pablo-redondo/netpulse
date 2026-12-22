/** Las crestas antes de tener datos: solo las líneas base. */
export function Flatline() {
  return (
    <div className="flatline" aria-hidden>
      {Array.from({ length: 14 }, (_, i) => (
        <span key={i} style={{ animationDelay: `${i * 90}ms` }} />
      ))}
    </div>
  );
}
