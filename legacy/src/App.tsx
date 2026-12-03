import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './lib/auth'
import { BoutiqueProvider } from './lib/store'
import { Layout } from './components/Layout'
import { Login } from './pages/Login'
import { Dashboard } from './pages/Dashboard'
import { Stock } from './pages/Stock'
import { Sales } from './pages/Sales'
import { Deliveries } from './pages/Deliveries'
import { Livreurs } from './pages/Livreurs'
import { Reports } from './pages/Reports'
import { Users } from './pages/Users'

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
        <Route path="utilisateurs" element={<Guard path="/utilisateurs" element={<Users />} />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
