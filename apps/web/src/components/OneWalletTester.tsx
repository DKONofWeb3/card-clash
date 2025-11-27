// apps/web/src/components/OneWalletTester.tsx
'use client';

import React, { useState } from 'react';
import { useOneWallet } from '../hooks/useOneWallet';

export function OneWalletTester() {
  const { wallet, account, connecting, connect, sendTestTx } = useOneWallet();
  const [sending, setSending] = useState(false);
  const [lastResult, setLastResult] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const handleConnect = async () => {
    setError(null);
    try {
      await connect();
    } catch (e: any) {
      console.error(e);
      setError(e?.message || 'Failed to connect wallet');
    }
  };

  const handleSendTx = async () => {
    setError(null);
    setSending(true);
    try {
      const res = await sendTestTx(0.001); // 0.001 OCT, adjust as needed
      setLastResult(res);
    } catch (e: any) {
      console.error(e);
      setError(e?.message || 'Failed to send tx');
    } finally {
      setSending(false);
    }
  };

  return (
    <div style={{ padding: 16, border: '1px solid #eee', borderRadius: 8, marginTop: 16 }}>
      <h3>OneWallet Testnet Integration</h3>
      <button onClick={handleConnect} disabled={connecting}>
        {connecting ? 'Connecting…' : 'Connect OneWallet'}
      </button>

      {account && (
        <div style={{ marginTop: 8 }}>
          <div>Connected wallet: {wallet?.name}</div>
          <div>Address: {account.address}</div>
        </div>
      )}

      <div style={{ marginTop: 12 }}>
        <button onClick={handleSendTx} disabled={!account || sending}>
          {sending ? 'Sending tx…' : 'Send Test Transaction'}
        </button>
      </div>

      {error && (
        <pre style={{ marginTop: 12, color: 'red', whiteSpace: 'pre-wrap' }}>{error}</pre>
      )}

      {lastResult && (
        <pre
          style={{
            marginTop: 12,
            background: '#f8f8f8',
            padding: 8,
            maxHeight: 240,
            overflow: 'auto',
          }}
        >
          {JSON.stringify(lastResult, null, 2)}
        </pre>
      )}
    </div>
  );
}

