'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BRAND_NAME, type AuthUserDto } from '@eclat-plus/shared';
import {
  clearSession,
  fetchMe,
  getStoredToken,
  getStoredUser,
  logoutRequest,
} from '@/lib/api';

export default function HomePage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUserDto | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      router.replace('/login');
      return;
    }

    const cached = getStoredUser();
    if (cached) setUser(cached);

    fetchMe(token)
      .then((me) => setUser(me))
      .catch(() => {
        clearSession();
        router.replace('/login');
      })
      .finally(() => setLoading(false));
  }, [router]);

  async function onLogout() {
    const token = getStoredToken();
    if (token) await logoutRequest(token);
    clearSession();
    router.replace('/login');
  }

  if (loading && !user) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <p className="text-[var(--brand-muted)]">Vérification de session…</p>
      </main>
    );
  }

  if (!user) return null;

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col px-4 py-10">
      <header className="mb-10 flex items-start justify-between gap-4">
        <div>
          <p className="brand-display text-3xl font-bold text-[var(--brand-ink)] sm:text-4xl">
            {BRAND_NAME}
          </p>
          <p className="mt-2 text-sm text-[var(--brand-muted)]">
            Session authentifiée — fondations Phase 2
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="rounded-xl border border-[rgba(44,36,32,0.15)] bg-white/70 px-4 py-2 text-sm font-medium transition hover:bg-white"
        >
          Déconnexion
        </button>
      </header>

      <section className="animate-[rise_0.5s_ease] rounded-2xl border border-[rgba(184,148,63,0.25)] bg-white/75 p-6 backdrop-blur-md">
        <h1 className="text-xl font-semibold">Vous êtes connecté</h1>
        <p className="mt-2 text-[var(--brand-muted)]">
          Bonjour <strong>{user.name}</strong> (@{user.username}).
        </p>

        <dl className="mt-6 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-[var(--brand-muted)]">Rôles</dt>
            <dd className="mt-1 font-medium">{user.roles.join(', ')}</dd>
          </div>
          <div>
            <dt className="text-[var(--brand-muted)]">E-mail</dt>
            <dd className="mt-1 font-medium">{user.email || '—'}</dd>
          </div>
        </dl>

        <p className="mt-6 text-sm text-[var(--brand-muted)]">
          Aucun module métier n’est encore branché dans la navigation (volontaire
          Phase 2). Les commandes, stocks et finances arriveront dans les phases
          suivantes.
        </p>
      </section>

      <style jsx>{`
        @keyframes rise {
          from {
            opacity: 0;
            transform: translateY(10px);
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
