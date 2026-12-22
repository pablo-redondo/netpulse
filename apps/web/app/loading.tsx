import { Flatline } from '@/components/flatline';

export default function Loading() {
  return (
    <section className="hero is-waiting" aria-busy>
      <div className="wrap">
        <div className="hero-head">
          <p className="hero-title" role="status">
            Escuchando la red
          </p>
        </div>
        <Flatline />
      </div>
    </section>
  );
}
