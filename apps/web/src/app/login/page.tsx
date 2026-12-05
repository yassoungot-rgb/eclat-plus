'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BRAND_NAME } from '@eclat-plus/shared';
import {
  getStoredToken,
  loginRequest,
  persistSession,
} from '@/lib/api';

/** Modes d’accès démo (page de garde) — credentials alignés sur le seed local. */
const ACCESS_MODES = [
  {
    id: 'superadmin',
    label: 'Super Admin',
    username: 'Yass2',
    password: 'Yass@76660845',
  },
  {
    id: 'admin',
    label: 'Admin',
    username: 'admin',
    password: 'admin123',
  },
  {
    id: 'livreur',
    label: 'Livreur',
    username: 'livreur',
    password: 'livreur123',
  },
  {
    id: 'caissiere',
    label: 'Caissière',
    username: 'vendeur',
    password: 'vendeur123',
  },
  {
    id: 'gerant',
    label: 'Gérant',
    username: 'gerant',
    password: 'gerant123',
  },
] as const;

type AccessModeId = (typeof ACCESS_MODES)[number]['id'] | '';

export default function LoginPage() {
  const router = useRouter();
  const [accessMode, setAccessMode] = useState<AccessModeId>('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (getStoredToken()) {
      router.replace('/home');
    }
  }, [router]);

  function onAccessModeChange(modeId: AccessModeId) {
    setAccessMode(modeId);
    setError(null);
    if (!modeId) return;
    const mode = ACCESS_MODES.find((m) => m.id === modeId);
    if (!mode) return;
    setUsername(mode.username);
    setPassword(mode.password);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = await loginRequest(username.trim(), password);
      persistSession(result.accessToken, result.user);
      const courierOnly =
        result.user.roles.includes('DELIVERY') &&
        !result.user.roles.some((r) =>
          ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'SALES_AGENT'].includes(r),
        );
      router.replace(courierOnly ? '/courier' : '/home');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de connexion');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-40"
        style={{
          backgroundImage:
            'url("data:image/svg+xml,%3Csvg width=\'60\' height=\'60\' viewBox=\'0 0 60 60\' xmlns=\'http://www.w3.org/2000/svg\'%3E%3Cg fill=\'none\' fill-rule=\'evenodd\'%3E%3Cg fill=\'%23c97b84\' fill-opacity=\'0.12\'%3E%3Cpath d=\'M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z\'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E")',
        }}
      />

      <section className="relative w-full max-w-md animate-[fadeIn_0.6s_ease]">
        <div className="mb-8 text-center">
          <p className="brand-display text-4xl font-bold tracking-wide text-[var(--brand-ink)] sm:text-5xl">
            {BRAND_NAME}
          </p>
          <p className="mt-3 text-sm text-[var(--brand-muted)]">
            Connexion équipe boutique — Côte d’Ivoire
          </p>
        </div>

        <form
          onSubmit={onSubmit}
          className="rounded-2xl border border-[rgba(201,123,132,0.25)] bg-white/70 p-6 shadow-[0_20px_60px_rgba(44,36,32,0.08)] backdrop-blur-md"
        >
          <label className="mb-4 block">
            <span className="mb-1.5 block text-sm font-medium">Mode d’accès</span>
            <select
              className="w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2.5 outline-none ring-[var(--brand-gold)] transition focus:ring-2"
              value={accessMode}
              onChange={(e) => onAccessModeChange(e.target.value as AccessModeId)}
              aria-label="Mode d’accès"
            >
              <option value="">Choisir un mode…</option>
              {ACCESS_MODES.map((mode) => (
                <option key={mode.id} value={mode.id}>
                  {mode.label}
                </option>
              ))}
            </select>
          </label>

          <label className="mb-4 block">
            <span className="mb-1.5 block text-sm font-medium">Identifiant</span>
            <input
              className="w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2.5 outline-none ring-[var(--brand-gold)] transition focus:ring-2"
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                setAccessMode('');
              }}
              autoComplete="username"
              required
            />
          </label>

          <label className="mb-5 block">
            <span className="mb-1.5 block text-sm font-medium">Mot de passe</span>
            <input
              type="password"
              className="w-full rounded-xl border border-[rgba(44,36,32,0.12)] bg-white px-3 py-2.5 outline-none ring-[var(--brand-gold)] transition focus:ring-2"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setAccessMode('');
              }}
              autoComplete="current-password"
              required
            />
          </label>

          {error ? (
            <p className="mb-4 rounded-lg bg-[#fde8e8] px-3 py-2 text-sm text-[#8a2f2f]">
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-[var(--brand-rose-deep)] px-4 py-3 text-sm font-semibold text-white transition hover:brightness-105 disabled:opacity-60"
          >
            {loading ? 'Connexion…' : 'Se connecter'}
          </button>
        </form>
      </section>

      <style jsx>{`
        @keyframes fadeIn {
          from {
            opacity: 0;
            transform: translateY(8px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
      `}</style>
    </main>
  );
}
