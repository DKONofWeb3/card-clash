// apps/web/src/lib/onechain.ts
export type OcOk<T = any> = { ok: true } & T;
export type OcErr = { ok: false; error: string };

const SERVER = process.env.NEXT_PUBLIC_SERVER_URL ?? 'http://localhost:4000';

async function ocFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${SERVER}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
    cache: 'no-store',
  });
  if (!res.ok) {
    let msg = `${res.status}`;
    try {
      const j = await res.json();
      msg = j?.error || msg;
    } catch {}
    throw new Error(msg);
  }
  return res.json();
}

/* ---------- Public helpers ---------- */

export async function ocGetBalance(wallet: string) {
  return ocFetch<{ ok: boolean; balance: string }>(`/api/onechain/balance/${encodeURIComponent(wallet)}`);
}

export async function ocFaucet(wallet: string, amount: string = '100') {
  return ocFetch<OcOk | OcErr>(`/api/onechain/faucet`, {
    method: 'POST',
    body: JSON.stringify({ wallet, amount }),
  });
}

export async function ocStake(matchId: string, wallet: string, amount: string) {
  return ocFetch<OcOk | OcErr>(`/api/onechain/escrow/stake`, {
    method: 'POST',
    body: JSON.stringify({ matchId, wallet, amount }),
  });
}

export async function ocPayout(matchId: string, winner: string) {
  return ocFetch<OcOk | OcErr>(`/api/onechain/escrow/payout`, {
    method: 'POST',
    body: JSON.stringify({ matchId, winner }),
  });
}
