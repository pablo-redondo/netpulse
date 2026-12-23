import Link from 'next/link';
import { IdleSwitch } from '@/components/port';

export default function NotFound() {
  return (
    <section className="hero is-full">
      <div className="wrap">
        <div className="hero-head">
          <div>
            <h1>Aquí no hay nada</h1>
            <p className="hero-lead">La dirección no existe, o es de algo que ya no se vigila.</p>
          </div>
            <Link href="/" className="button">
              Ver todos los servicios
            </Link>
        </div>
        <IdleSwitch off />
      </div>
    </section>
  );
}
