import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type {
  AppData,
  Delivery,
  DeliveryStatus,
  Livreur,
  Product,
  Sale,
} from '../types'
import { api } from './api'
import { useAuth } from './auth'

interface BoutiqueStore {
  data: AppData
  loading: boolean
  refresh: () => Promise<void>
  lowStockProducts: Product[]
  activeLivreurs: Livreur[]
  addProduct: (input: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>
  updateProduct: (id: string, patch: Partial<Product>) => Promise<void>
  deleteProduct: (id: string) => Promise<void>
  adjustStock: (productId: string, delta: number, note?: string) => Promise<void>
  recordSale: (input: {
    items: { productId: string; quantity: number }[]
    paymentMethod: Sale['paymentMethod']
    reduction?: number
    customerName?: string
    note?: string
    sellerId?: string
    sellerName?: string
    createDelivery?: {
      customerPhone: string
      address: string
      city: string
      carrierId: string
      deliveryFee?: number
    }
  }) => Promise<{ ok: true; sale: Sale } | { ok: false; error: string }>
  cancelSale: (
    saleId: string,
    password: string,
  ) => Promise<{ ok: true; sale: Sale } | { ok: false; error: string }>
  updateSale: (input: {
    saleId: string
    items: { productId: string; quantity: number }[]
    paymentMethod: Sale['paymentMethod']
    reduction?: number
    customerName?: string
    note?: string
    deliveryFee?: number
    delivery?: {
      customerPhone: string
      address: string
      city: string
      carrierId: string
    }
  }) => Promise<{ ok: true; sale: Sale; delivery?: Delivery } | { ok: false; error: string }>
  updateDeliveryStatus: (
    id: string,
    status: DeliveryStatus,
    password?: string,
  ) => Promise<{ ok: true; delivery: Delivery; sale?: Sale } | { ok: false; error: string }>
  confirmDeliveryPayment: (
    id: string,
  ) => Promise<{ ok: true; delivery: Delivery } | { ok: false; error: string }>
  addDelivery: (input: {
    customerName: string
    customerPhone: string
    address: string
    city: string
    items: { productId: string; quantity: number }[]
    carrierId: string
    note?: string
  }) => Promise<{ ok: true; delivery: Delivery } | { ok: false; error: string }>
  addLivreur: (
    input: Omit<Livreur, 'id' | 'createdAt' | 'updatedAt'>,
  ) => Promise<{ ok: true; livreur: Livreur } | { ok: false; error: string }>
  updateLivreur: (id: string, patch: Partial<Livreur>) => Promise<void>
  deleteLivreur: (id: string) => Promise<void>
}

const empty: AppData = {
  products: [],
  sales: [],
  deliveries: [],
  movements: [],
  livreurs: [],
  version: 8,
}

const Ctx = createContext<BoutiqueStore | null>(null)

const SYNC_POLL_MS = 3000

export function BoutiqueProvider({ children }: { children: ReactNode }) {
  const { user, canAccess } = useAuth()
  const [data, setData] = useState<AppData>(empty)
  const [loading, setLoading] = useState(false)

  const refresh = useCallback(async (opts?: { silent?: boolean }) => {
    if (!user) {
      setData(empty)
      return
    }
    if (!opts?.silent) setLoading(true)
    try {
      const settled = await Promise.allSettled([
        api<{ products: Product[] }>('/api/products'),
        api<{ sales: Sale[] }>('/api/sales'),
        api<{ deliveries: Delivery[] }>('/api/deliveries'),
        api<{ movements: AppData['movements'] }>('/api/movements'),
        api<{ livreurs: Livreur[] }>('/api/livreurs'),
      ])
      const products = settled[0].status === 'fulfilled' ? settled[0].value.products : []
      const sales = settled[1].status === 'fulfilled' ? settled[1].value.sales : []
      const deliveries = settled[2].status === 'fulfilled' ? settled[2].value.deliveries : []
      const movements = settled[3].status === 'fulfilled' ? settled[3].value.movements : []
      const livreurs = settled[4].status === 'fulfilled' ? settled[4].value.livreurs : []
      setData({ products, sales, deliveries, movements, livreurs, version: 8 })
    } finally {
      if (!opts?.silent) setLoading(false)
    }
  }, [user])

  useEffect(() => {
    void refresh()
  }, [refresh])

  // Keep ventes/livraisons in sync across sessions when a livreur updates a delivery.
  useEffect(() => {
    if (!user) return
    const watchesSalesOrDeliveries =
      canAccess('/ventes') || canAccess('/livraisons') || canAccess('/rapports') || canAccess('/stock')
    if (!watchesSalesOrDeliveries) return

    let cancelled = false
    let lastRevision = ''
    let inFlight = false

    const pullIfChanged = async () => {
      if (cancelled || inFlight) return
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      inFlight = true
      try {
        const { revision } = await api<{ revision: string }>('/api/sync')
        if (cancelled || !revision) return
        if (!lastRevision) {
          lastRevision = revision
          return
        }
        if (revision !== lastRevision) {
          lastRevision = revision
          await refresh({ silent: true })
        }
      } catch {
        /* ignore transient sync errors */
      } finally {
        inFlight = false
      }
    }

    void pullIfChanged()
    const timer = window.setInterval(() => {
      void pullIfChanged()
    }, SYNC_POLL_MS)

    const onVisible = () => {
      if (document.visibilityState === 'visible') void pullIfChanged()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)

    return () => {
      cancelled = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [user, canAccess, refresh])

  const value = useMemo<BoutiqueStore>(
    () => ({
      data,
      loading,
      refresh: () => refresh(),
      lowStockProducts: data.products.filter((p) => p.quantity <= p.lowStockThreshold),
      activeLivreurs: data.livreurs.filter((l) => l.active),
      addProduct: async (input) => {
        await api('/api/products', { method: 'POST', json: input })
        await refresh()
      },
      updateProduct: async (id, patch) => {
        await api(`/api/products/${id}`, { method: 'PATCH', json: patch })
        await refresh()
      },
      deleteProduct: async (id) => {
        await api(`/api/products/${id}`, { method: 'DELETE' })
        await refresh()
      },
      adjustStock: async (productId, delta, note) => {
        await api(`/api/products/${productId}/adjust`, {
          method: 'POST',
          json: { delta, note },
        })
        await refresh()
      },
      recordSale: async (input) => {
        try {
          const res = await api<{ sale: Sale }>('/api/sales', { method: 'POST', json: input })
          await refresh()
          return { ok: true as const, sale: res.sale }
        } catch (e) {
          return { ok: false as const, error: e instanceof Error ? e.message : 'Erreur.' }
        }
      },
      cancelSale: async (saleId, password) => {
        try {
          const res = await api<{ sale: Sale }>(`/api/sales/${saleId}/cancel`, {
            method: 'POST',
            json: { password },
          })
          await refresh()
          return { ok: true as const, sale: res.sale }
        } catch (e) {
          return { ok: false as const, error: e instanceof Error ? e.message : 'Erreur.' }
        }
      },
      updateSale: async (input) => {
        try {
          const { saleId, ...json } = input
          const res = await api<{ sale: Sale; delivery?: Delivery }>(`/api/sales/${saleId}`, {
            method: 'PATCH',
            json,
          })
          await refresh()
          return { ok: true as const, sale: res.sale, delivery: res.delivery }
        } catch (e) {
          return { ok: false as const, error: e instanceof Error ? e.message : 'Erreur.' }
        }
      },
      updateDeliveryStatus: async (id, status, password) => {
        try {
          const res = await api<{ delivery: Delivery; sale?: Sale }>(`/api/deliveries/${id}/status`, {
            method: 'PATCH',
            json: { status, ...(password ? { password } : {}) },
          })
          await refresh()
          return { ok: true as const, delivery: res.delivery, sale: res.sale }
        } catch (e) {
          return { ok: false as const, error: e instanceof Error ? e.message : 'Erreur.' }
        }
      },
      confirmDeliveryPayment: async (id) => {
        try {
          const res = await api<{ delivery: Delivery }>(`/api/deliveries/${id}/confirm-payment`, {
            method: 'POST',
          })
          await refresh()
          return { ok: true as const, delivery: res.delivery }
        } catch (e) {
          return { ok: false as const, error: e instanceof Error ? e.message : 'Erreur.' }
        }
      },
      addDelivery: async (input) => {
        try {
          const res = await api<{ delivery: Delivery }>('/api/deliveries', {
            method: 'POST',
            json: input,
          })
          await refresh()
          return { ok: true as const, delivery: res.delivery }
        } catch (e) {
          return { ok: false as const, error: e instanceof Error ? e.message : 'Erreur.' }
        }
      },
      addLivreur: async (input) => {
        try {
          const res = await api<{ livreur: Livreur }>('/api/livreurs', {
            method: 'POST',
            json: input,
          })
          await refresh()
          return { ok: true as const, livreur: res.livreur }
        } catch (e) {
          return { ok: false as const, error: e instanceof Error ? e.message : 'Erreur.' }
        }
      },
      updateLivreur: async (id, patch) => {
        await api(`/api/livreurs/${id}`, { method: 'PATCH', json: patch })
        await refresh()
      },
      deleteLivreur: async (id) => {
        await api(`/api/livreurs/${id}`, { method: 'DELETE' })
        await refresh()
      },
    }),
    [data, loading, refresh],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useBoutique() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useBoutique hors BoutiqueProvider')
  return ctx
}
