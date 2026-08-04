import { Link } from 'react-router-dom';
import { MapPin, ShieldCheck, Radio, ArrowRight } from 'lucide-react';
import { Button } from '../components/ui/primitives';

const FEATURES = [
  {
    icon: ShieldCheck,
    title: 'Pay held in escrow',
    body: 'Your M-Pesa payment is held securely and only released to your mover once you confirm delivery.',
  },
  {
    icon: Radio,
    title: 'Live tracking',
    body: 'Watch your mover on the map in real time from pickup to drop-off — no guessing, no calling around.',
  },
  {
    icon: MapPin,
    title: 'Verified movers',
    body: 'Every mover on the platform is ID-checked before they can accept a job.',
  },
];

export default function Landing() {
  return (
    <div className="min-h-dvh bg-paper">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 py-5 md:px-8">
        <span className="font-display text-xl font-bold text-navy">HaulIt</span>
        <Link to="/login" className="text-sm font-semibold text-navy">
          Log in
        </Link>
      </header>

      <section className="bg-navy px-4 py-16 text-white md:px-8 md:py-24">
        <div className="mx-auto max-w-3xl text-center">
          <h1 className="font-display text-4xl font-bold leading-tight md:text-6xl">Moving, made trackable.</h1>
          <p className="mx-auto mt-4 max-w-xl text-base text-white/80 md:text-lg">
            Book a verified mover, track your furniture live on the map, and pay safely with M-Pesa — held in escrow
            until your delivery is confirmed.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link to="/register?role=customer" className="w-full sm:w-auto">
              <Button variant="accent" className="w-full px-6 sm:w-auto">
                Book a move <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </Link>
            <Link to="/register?role=mover" className="w-full sm:w-auto">
              <Button variant="ghost" className="w-full border-white/30 bg-white/5 px-6 text-white hover:bg-white/10 sm:w-auto">
                Drive for HaulIt
              </Button>
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 py-14 md:px-8">
        <div className="grid gap-6 sm:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, body }) => (
            <div key={title} className="rounded-xl border border-line bg-paper-raised p-5">
              <Icon className="h-6 w-6 text-amber" aria-hidden="true" />
              <h3 className="mt-3 font-display text-base font-semibold text-ink">{title}</h3>
              <p className="mt-1.5 text-sm text-slate">{body}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-line px-4 py-6 text-center text-xs text-slate md:px-8">
        HaulIt · Nairobi, Kenya
      </footer>
    </div>
  );
}
