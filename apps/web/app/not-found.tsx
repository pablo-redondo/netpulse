import Link from 'next/link';

export default function NotFound() {
  return (
    <section className="hero is-full">
      <div className="wrap">
        <div className="hero-head">
          <h1>Aquí no hay nada</h1>
          <div className="hero-side">
            <p>La dirección no existe, o es de algo que ya no se vigila.</p>
            <Link href="/" className="button">
              Ver todos los servicios
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
