import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  Bike,
  LayoutDashboard,
  LogOut,
  Menu,
  MoreHorizontal,
  Package,
  ShoppingBag,
  Truck,
  Users,
  BarChart3,
  Wallet,
  Building2,
  ShoppingBasket,
  Receipt,
  Landmark,
  X,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useAuth } from '../lib/auth'
import { MODULE_LABELS, ROLE_ACCESS_MODES, ROLE_LABELS, type AppRoute } from '../lib/roles'

const NAV: { to: AppRoute; label: string; icon: typeof Package; short: string }[] = [
  { to: '/', label: MODULE_LABELS['/'], short: 'Accueil', icon: LayoutDashboard },
  { to: '/stock', label: MODULE_LABELS['/stock'], short: 'Stock', icon: Package },
  { to: '/ventes', label: MODULE_LABELS['/ventes'], short: 'Ventes', icon: ShoppingBag },
  { to: '/livraisons', label: MODULE_LABELS['/livraisons'], short: 'Courses', icon: Truck },
  { to: '/livreurs', label: MODULE_LABELS['/livreurs'], short: 'Livreurs', icon: Bike },
  { to: '/finances', label: MODULE_LABELS['/finances'], short: 'Finance', icon: Wallet },
  { to: '/fournisseurs', label: MODULE_LABELS['/fournisseurs'], short: 'Fourn.', icon: Building2 },
  { to: '/achats', label: MODULE_LABELS['/achats'], short: 'Achats', icon: ShoppingBasket },
  { to: '/depenses', label: MODULE_LABELS['/depenses'], short: 'Dépenses', icon: Receipt },
  { to: '/tresorerie', label: MODULE_LABELS['/tresorerie'], short: 'Caisse', icon: Landmark },
  { to: '/rapports', label: MODULE_LABELS['/rapports'], short: 'Stats', icon: BarChart3 },
  { to: '/utilisateurs', label: MODULE_LABELS['/utilisateurs'], short: 'Comptes', icon: Users },
]

export function Layout() {
  const { user, canAccess, logout } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const links = useMemo(() => NAV.filter((n) => canAccess(n.to)), [canAccess])

  // Bottom bar: up to 4 primary tabs + “Plus” if needed
  const primary = links.slice(0, links.length <= 5 ? 5 : 4)
  const overflow = links.length > 5 ? links.slice(4) : []

  return (
    <div className="app-shell">
      {open && <button type="button" className="nav-scrim" aria-label="Fermer le menu" onClick={() => setOpen(false)} />}
      <aside className={`sidebar${open ? ' open' : ''}`}>
        <div className="sidebar-brand">
          <img src="/logo-eclat-plus.jpg" alt="" width={48} height={48} />
          <div>
            <div className="sidebar-title">GEST-ECLAT+</div>
            <div className="sidebar-tag">ECLAT PLUS · mobile & web</div>
          </div>
          <button type="button" className="sidebar-close" onClick={() => setOpen(false)}>
            <X size={18} />
          </button>
        </div>
        <nav className="sidebar-nav">
          {links.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/'} onClick={() => setOpen(false)}>
              <Icon size={18} /> {label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-user">
          <div className="sidebar-user-name">{user?.name}</div>
          <div className="sidebar-user-role">
            {user ? `${ROLE_LABELS[user.role]} · ${ROLE_ACCESS_MODES[user.role].title}` : ''}
          </div>
          <button
            type="button"
            className="btn btn-logout btn-sm"
            onClick={async () => {
              await logout()
              navigate('/connexion')
            }}
          >
            <LogOut size={14} /> Déconnexion
          </button>
        </div>
      </aside>

      <div className="main">
        <header className="mobile-topbar">
          <button type="button" className="mobile-menu" onClick={() => setOpen(true)}>
            <Menu size={18} />
          </button>
          <div className="mobile-topbar-brand">
            <img src="/logo-eclat-plus.jpg" alt="" width={28} height={28} />
            <span>GEST-ECLAT+</span>
          </div>
          <span className="mobile-topbar-role">{user ? ROLE_LABELS[user.role] : ''}</span>
        </header>
        <div className="main-scroll">
          <Outlet />
        </div>
      </div>

      <nav className="bottom-nav" aria-label="Navigation mobile">
        {primary.map(({ to, short, icon: Icon }) => (
          <NavLink key={to} to={to} end={to === '/'} className="bottom-nav-link">
            <Icon size={20} />
            <span>{short}</span>
          </NavLink>
        ))}
        {overflow.length > 0 && (
          <button type="button" className="bottom-nav-link" onClick={() => setOpen(true)}>
            <MoreHorizontal size={20} />
            <span>Plus</span>
          </button>
        )}
      </nav>
    </div>
  )
}
