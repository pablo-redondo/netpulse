import { IdleSwitch } from '@/components/port';

export default function Loading() {
  return (
    <section className="hero is-waiting" aria-busy>
      <div className="wrap">
        <div className="hero-head">
          <p className="hero-title" role="status">
            Encendiendo el switch
          </p>
        </div>
        <IdleSwitch />
      </div>
    </section>
  );
}
