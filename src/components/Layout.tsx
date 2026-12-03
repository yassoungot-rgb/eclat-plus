import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  Bike,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  ShoppingBag,
  Truck,
  Users,
  BarChart3,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { MODULE_LABELS, ROLE_ACCESS_MODES, ROLE_LABELS, type AppRoute } from '../lib/roles'

const NAV: { to: AppRoute; label: string; icon: typeof Package }[] = [
  { to: '/', label: MODULE_LABELS['/'], icon: LayoutDashboard },
  { to: '/stock', label: MODULE_LABELS['/stock'], icon: Package },
  { to: '/ventes', label: MODULE_LABELS['/ventes'], icon: ShoppingBag },
  { to: '/livraisons', label: MODULE_LABELS['/livraisons'], icon: Truck },
  { to: '/livreurs', label: MODULE_LABELS['/livreurs'], icon: Bike },
  { to: '/rapports', label: MODULE_LABELS['/rapports'], icon: BarChart3 },
  { to: '/utilisateurs', label: MODULE_LABELS['/utilisateurs'], icon: Users },
]

export function Layout() {
  const { user, canAccess, logout } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const links = NAV.filter((n) => canAccess(n.to))

  return (
    <div className="app-shell">
      <aside className={`sidebar${open ? ' open' : ''}`}>
        <div className="sidebar-brand">
          <img src="/logo-eclat-plus.jpg" alt="" width={48} height={48} />
          <div>
            <div className="sidebar-title">ECLAT PLUS</div>
            <div className="sidebar-tag">Gestion boutique</div>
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
            className="btn btn-ghost btn-sm"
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
        <button type="button" className="mobile-menu" onClick={() => setOpen(true)}>
          <Menu size={18} /> Menu
        </button>
        <Outlet />
      </div>
    </div>
  )
}
