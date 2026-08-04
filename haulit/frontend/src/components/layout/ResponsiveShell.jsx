import { NavLink, useNavigate } from 'react-router-dom';
import { Package, PlusCircle, LogOut, Compass } from 'lucide-react';
import { useAuthStore } from '../../store/auth.store';

const CUSTOMER_NAV = [
  { to: '/app/dashboard', label: 'Bookings', icon: Package },
  { to: '/app/new-booking', label: 'Book a move', icon: PlusCircle },
];

const MOVER_NAV = [
  { to: '/app/mover', label: 'Job board', icon: Compass },
];

/**
 * One layout, two arrangements — this is CSS-driven (Tailwind's `md:`
 * breakpoint), not a JS device check, so there's no layout flash and no
 * duplicated navigation logic to keep in sync.
 */
export function ResponsiveShell({ children }) {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const navigate = useNavigate();
  const navItems = user?.role === 'mover' ? MOVER_NAV : CUSTOMER_NAV;

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-dvh bg-paper md:flex">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-line bg-paper-raised md:flex">
        <div className="px-6 py-6">
          <span className="font-display text-xl font-bold text-navy">HaulIt</span>
        </div>
        <nav className="flex flex-1 flex-col gap-1 px-3">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive ? 'bg-navy text-white' : 'text-ink hover:bg-navy/5'
                }`
              }
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-line px-3 py-4">
          <p className="truncate px-3 text-sm font-semibold text-ink">{user?.fullName}</p>
          <p className="px-3 text-xs text-slate capitalize">{user?.role}</p>
          <button
            onClick={handleLogout}
            className="mt-2 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate hover:bg-navy/5"
          >
            <LogOut className="h-5 w-5" aria-hidden="true" />
            Log out
          </button>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="flex items-center justify-between border-b border-line bg-paper-raised px-4 py-3 md:hidden">
        <span className="font-display text-lg font-bold text-navy">HaulIt</span>
        <button onClick={handleLogout} aria-label="Log out" className="p-2 text-slate">
          <LogOut className="h-5 w-5" aria-hidden="true" />
        </button>
      </header>

      <main className="flex-1 pb-20 md:pb-0">
        <div className="mx-auto max-w-3xl px-4 py-6 md:px-8 md:py-10">{children}</div>
      </main>

      {/* Mobile bottom tab bar — thumb-reachable, min 44px targets */}
      <nav className="fixed inset-x-0 bottom-0 z-10 flex border-t border-line bg-paper-raised md:hidden">
        {navItems.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex min-h-16 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium ${
                isActive ? 'text-amber' : 'text-slate'
              }`
            }
          >
            <Icon className="h-5 w-5" aria-hidden="true" />
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
