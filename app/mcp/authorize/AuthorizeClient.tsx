"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from "firebase/auth";
import { Loader2, ShieldCheck } from "lucide-react";
import { auth } from "@/config/firebase";

const PARAMS = ["response_type", "client_id", "redirect_uri", "code_challenge", "code_challenge_method", "state", "scope", "resource"] as const;

export default function AuthorizeClient() {
  const sp = useSearchParams();
  const params = Object.fromEntries(PARAMS.map((k) => [k, sp.get(k) ?? ""])) as Record<(typeof PARAMS)[number], string>;
  const [client, setClient] = useState<{ name?: string; error?: string } | null>(null);
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => onAuthStateChanged(auth, (u) => setUser(u)), []);
  useEffect(() => {
    const q = new URLSearchParams({ client_id: params.client_id, redirect_uri: params.redirect_uri });
    fetch(`/api/mcp/oauth/authorize?${q}`)
      .then((r) => r.json())
      .then(setClient)
      .catch(() => setClient({ error: "Anfrage konnte nicht geprüft werden" }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- nur beim Öffnen
  }, []);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch {
      setError("Anmeldung fehlgeschlagen. Bitte E-Mail und Passwort prüfen.");
    } finally {
      setBusy(false);
    }
  }

  async function allow() {
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/mcp/oauth/authorize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...params, idToken: await user.getIdToken(true) }),
      });
      const j = (await res.json()) as { redirect?: string; error?: string };
      if (!res.ok || !j.redirect) throw new Error(j.error || "Freigabe fehlgeschlagen");
      window.location.href = j.redirect;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Freigabe fehlgeschlagen");
      setBusy(false);
    }
  }

  function deny() {
    try {
      const back = new URL(params.redirect_uri);
      back.searchParams.set("error", "access_denied");
      if (params.state) back.searchParams.set("state", params.state);
      window.location.href = back.toString();
    } catch {
      window.history.back();
    }
  }

  const input = "mt-1 block h-11 w-full rounded-lg border border-gray-300 px-3 text-sm focus:border-green-500 focus:outline-none";

  return (
    <div className='flex min-h-screen items-center justify-center bg-gray-50 p-4'>
      <div className='w-full max-w-md rounded-2xl bg-white p-6 shadow-sm ring-1 ring-gray-200 sm:p-8'>
        <div className='flex items-center gap-3'>
          <span className='flex h-11 w-11 items-center justify-center rounded-xl bg-green-100 text-green-700'>
            <ShieldCheck className='h-6 w-6' />
          </span>
          <div>
            <h1 className='text-lg font-bold text-gray-900'>Claude mit Umzugshelden verbinden</h1>
            <p className='text-sm text-gray-500'>Nur für Administratoren</p>
          </div>
        </div>

        {!client ? (
          <p className='mt-6 flex items-center gap-2 text-sm text-gray-500'>
            <Loader2 className='h-4 w-4 animate-spin' /> Prüfe Anfrage …
          </p>
        ) : client.error ? (
          <p className='mt-6 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800'>{client.error}</p>
        ) : (
          <>
            <div className='mt-6 rounded-xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200'>
              <p>
                <b>{client.name || "Claude"}</b> möchte Zugriff auf <b>alle Daten der Plattform</b> – lesen <b>und ändern</b> (Seiten, Ratgeber, Anfragen mit
                Kundendaten, CRM, SEO-Center).
              </p>
              <p className='mt-2'>Jede Änderung wird mit dem vorherigen Stand protokolliert und lässt sich rückgängig machen. Geben Sie den Zugang nur frei, wenn Sie die Verbindung selbst gestartet haben.</p>
            </div>

            {user === undefined ? (
              <p className='mt-6 flex items-center gap-2 text-sm text-gray-500'>
                <Loader2 className='h-4 w-4 animate-spin' /> Lade …
              </p>
            ) : !user ? (
              <form onSubmit={login} className='mt-6 space-y-3'>
                <label className='block text-sm font-medium text-gray-700'>
                  E-Mail
                  <input type='email' autoComplete='email' value={email} onChange={(e) => setEmail(e.target.value)} className={input} required />
                </label>
                <label className='block text-sm font-medium text-gray-700'>
                  Passwort
                  <input type='password' autoComplete='current-password' value={password} onChange={(e) => setPassword(e.target.value)} className={input} required />
                </label>
                <button type='submit' disabled={busy} className='inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-green-600 font-semibold text-white hover:bg-green-700 disabled:opacity-50'>
                  {busy && <Loader2 className='h-4 w-4 animate-spin' />} Anmelden
                </button>
              </form>
            ) : (
              <div className='mt-6'>
                <p className='text-sm text-gray-700'>
                  Angemeldet als <b>{user.email}</b>{" "}
                  <button type='button' onClick={() => signOut(auth)} className='text-green-700 hover:underline'>
                    (wechseln)
                  </button>
                </p>
                <div className='mt-4 grid grid-cols-2 gap-2'>
                  <button type='button' onClick={deny} disabled={busy} className='h-11 rounded-lg bg-white font-semibold text-gray-800 ring-1 ring-gray-300 hover:bg-gray-50 disabled:opacity-50'>
                    Ablehnen
                  </button>
                  <button type='button' onClick={allow} disabled={busy} className='inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-green-600 font-semibold text-white hover:bg-green-700 disabled:opacity-50'>
                    {busy && <Loader2 className='h-4 w-4 animate-spin' />} Zugriff erlauben
                  </button>
                </div>
              </div>
            )}
          </>
        )}
        {error && <p className='mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800'>{error}</p>}
      </div>
    </div>
  );
}
