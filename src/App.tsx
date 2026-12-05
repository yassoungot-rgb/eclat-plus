import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './lib/auth'
import { BoutiqueProvider } from './lib/store'
import { Layout } from './components/Layout'
import { Login } from './views/Login'
import { Register } from './views/Register'
import { ForgotPassword } from './views/ForgotPassword'
import { Dashboard } from './views/Dashboard'
import { Stock } from './views/Stock'
import { Sales } from './views/Sales'
import { Deliveries } from './views/Deliveries'
import { Livreurs } from './views/Livreurs'
import { Reports } from './views/Reports'
import { Users } from './views/Users'
import { Finance } from './views/Finance'
import { Suppliers } from './views/Suppliers'
import { Purchases } from './views/Purchases'
import { Expenses } from './views/Expenses'
import { Treasury } from './views/Treasury'

function Protected({ children }: { children: React.ReactNode }) {
  const { user, loading, canAccess } = useAuth()
  if (loading) return <div className="login-page"><p>Chargement…</p></div>
  if (!user) return <Navigate to="/connexion" replace />
  return <BoutiqueProvider>{children}</BoutiqueProvider>
}

function Guard({ path, element }: { path: string; element: React.ReactNode }) {
  const { canAccess, homePath } = useAuth()
  if (!canAccess(path)) return <Navigate to={homePath} replace />
  return <>{element}</>
}

export default function App() {
  return (
    <Routes>
      <Route path="/connexion" element={<Login />} />
      <Route path="/inscription" element={<Register />} />
      <Route path="/mot-de-passe-oublie" element={<ForgotPassword />} />
      <Route
        path="/"
        element={
          <Protected>
            <Layout />
          </Protected>
        }
      >
        <Route index element={<Guard path="/" element={<Dashboard />} />} />
        <Route path="stock" element={<Guard path="/stock" element={<Stock />} />} />
        <Route path="ventes" element={<Guard path="/ventes" element={<Sales />} />} />
        <Route path="livraisons" element={<Guard path="/livraisons" element={<Deliveries />} />} />
        <Route path="livreurs" element={<Guard path="/livreurs" element={<Livreurs />} />} />
        <Route path="rapports" element={<Guard path="/rapports" element={<Reports />} />} />
        <Route path="finances" element={<Guard path="/finances" element={<Finance />} />} />
        <Route path="fournisseurs" element={<Guard path="/fournisseurs" element={<Suppliers />} />} />
        <Route path="achats" element={<Guard path="/achats" element={<Purchases />} />} />
        <Route path="depenses" element={<Guard path="/depenses" element={<Expenses />} />} />
        <Route path="tresorerie" element={<Guard path="/tresorerie" element={<Treasury />} />} />
        <Route path="utilisateurs" element={<Guard path="/utilisateurs" element={<Users />} />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
