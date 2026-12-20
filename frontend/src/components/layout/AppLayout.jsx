// Shared shell for authenticated pages. Pages keep their own inner max-width/padding,
// so <main> does not add extra horizontal padding.
// Desktop nav stays on a single horizontal row (xl+); below xl it collapses cleanly to a drawer.

import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X, LogOut, Bell } from 'lucide-react';
import useAuth from '../../hooks/useAuth';
import { getNavItems, getRoleHome } from '../../routes/navConfig';
import { unreadCount } from '../../services/notificationService';

function navLinkClass({ isActive }) {
  return `shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-sm font-medium transition ${
    isActive ? 'bg-primary/10 text-primary' : 'text-ink hover:bg-background'
  }`;
}

export default function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [unread, setUnread] = useState(0);

  const navItems = getNavItems(user?.role);
  const home = getRoleHome(user?.role);

  useEffect(() => {
    if (user?.role !== 'learner') return;
    let active = true;
    unreadCount()
      .then((count) => {
        if (active) setUnread(count);
      })
      .catch(() => {
        if (active) setUnread(0);
      });
    return () => {
      active = false;
    };
  }, [user?.role, location.pathname]);

  function handleLogout() {
    logout();
    navigate('/', { replace: true });
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 border-b border-border bg-surface">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3">
          <Link to={home} className="shrink-0 whitespace-nowrap text-lg font-bold text-primary">
            FirstGear
          </Link>

          {/* Desktop single-row navigation */}
          {navItems.length > 0 && (
            <nav
              className="hidden flex-nowrap items-center justify-center gap-0.5 xl:flex"
              aria-label="Main navigation"
            >
              {navItems.map((item) => (
                <NavLink key={item.to} to={item.to} end={item.to === '/instructor' || item.to === '/parent'} className={navLinkClass}>
                  {item.label}
                </NavLink>
              ))}
            </nav>
          )}

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {user?.role === 'learner' && (
              <Link
                to="/learner/notifications"
                className="relative rounded-lg border border-border p-1.5 text-ink hover:border-primary"
                aria-label="Notifications"
              >
                <Bell size={18} />
                {unread > 0 && (
                  <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">
                    {unread > 99 ? '99+' : unread}
                  </span>
                )}
              </Link>
            )}
            {user?.name && (
              <span className="hidden max-w-[140px] truncate text-sm text-muted sm:inline" title={user.name}>
                {user.name}
              </span>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-ink hover:border-primary"
            >
              <LogOut size={16} />
              <span>Log out</span>
            </button>

            {navItems.length > 0 && (
              <button
                type="button"
                onClick={() => setMenuOpen((open) => !open)}
                className="rounded-lg border border-border p-1.5 text-ink xl:hidden"
                aria-label="Toggle navigation"
                aria-expanded={menuOpen}
              >
                {menuOpen ? <X size={20} /> : <Menu size={20} />}
              </button>
            )}
          </div>
        </div>

        {/* Tablet/Mobile drawer navigation */}
        {menuOpen && navItems.length > 0 && (
          <nav className="border-t border-border bg-surface px-4 py-2 xl:hidden" aria-label="Mobile navigation">
            <div className="mx-auto flex max-w-7xl flex-col gap-1">
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/instructor' || item.to === '/parent'}
                  className={navLinkClass}
                  onClick={() => setMenuOpen(false)}
                >
                  {item.label}
                </NavLink>
              ))}
            </div>
          </nav>
        )}
      </header>

      <main className="pb-10">
        <Outlet />
      </main>
    </div>
  );
}
