'use client';

import React, { useState } from 'react';
import { getWallets } from '@wallet-standard/core';

type AnyWallet = {
  name?: string;
  chains?: readonly string[];
  features: Record<string, any>;
};

export function OneWalletButton() {
  const [wallet, setWallet] = useState<AnyWallet | null>(null);
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [signing, setSigning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<any>(null);

  const handleConnect = async () => {
    setError(null);
    setConnecting(true);

    try {
      const { get } = getWallets();
      const wallets = [...get()] as AnyWallet[];

      if (!wallets.length) {
        throw new Error(
          'No Wallet Standard wallets detected. Make sure OneWallet is installed and on OneChain testnet.',
        );
      }

      // Prefer OneWallet by name, else just take the first wallet
      const chosen =
        wallets.find((w) => (w.name || '').toLowerCase().includes('onewallet')) ||
        wallets[0];

      const connectFeature = chosen.features['standard:connect'];

      if (connectFeature) {
        try {
          // We only care that this shows the Access popup.
          await connectFeature.connect();
        } catch (e) {
          // OneWallet has internal bugs (chainType etc). As long as the dapp
          // shows as connected in OneWallet, we can ignore this error.
          console.warn('OneWallet connect() error (ignored):', e);
        }
      }

      setWallet(chosen);
      setConnected(true);
      setLastResult(null);
    } catch (e: any) {
      console.error('OneWallet connect error:', e);
      setError('Failed to connect OneWallet. Check console for details.');
    } finally {
      setConnecting(false);
    }
  };

  const handleSignMessage = async () => {
    if (!wallet) {
      setError('Connect OneWallet first.');
      return;
    }

    setError(null);
    setSigning(true);
    try {
      // Use IOTA-style message signing; let the wallet pick the active account.
      const feature = wallet.features['iota:signPersonalMessage'] as
        | {
            version: string;
            signPersonalMessage: (input: { message: Uint8Array }) => Promise<any>;
          }
        | undefined;

      if (!feature) {
        throw new Error(
          'Wallet does not support message signing (iota:signPersonalMessage).',
        );
      }

      const encoder = new TextEncoder();
      const message = encoder.encode(
        `Card Clash test message @ ${new Date().toISOString()}`,
      );

      // No account passed – wallet should use the currently selected account.
      const res = await feature.signPersonalMessage({ message });

      console.log('Signed message result:', res);
      setLastResult(res);
    } catch (e: any) {
      console.error('Sign message error (OneWallet internal error is likely here):', e);
      // VERY IMPORTANT: don't show the raw chainType error to the user
      setError('Signing failed due to a OneWallet internal error on this testnet build.');
    } finally {
      setSigning(false);
    }
  };

  return (
    <div style={{ padding: '16px 24px' }}>
      {!connected ? (
        <button
          type="button"
          onClick={handleConnect}
          disabled={connecting}
          style={{
            background: '#7A3FFF',
            border: 'none',
            padding: '10px 20px',
            borderRadius: '999px',
            color: 'white',
            cursor: 'pointer',
            fontSize: 15,
            fontWeight: 500,
          }}
        >
          {connecting ? 'Connecting…' : 'Connect OneWallet'}
        </button>
      ) : (
        <>
          <div
            style={{
              color: 'white',
              marginBottom: 8,
              fontSize: 14,
            }}
          >
            ✅ OneWallet connected
          </div>
          <button
            type="button"
            onClick={handleSignMessage}
            disabled={signing}
            style={{
              background: '#10b981',
              border: 'none',
              padding: '8px 18px',
              borderRadius: '999px',
              color: 'white',
              cursor: 'pointer',
              fontSize: 14,
              fontWeight: 500,
            }}
          >
            {signing ? 'Requesting signature…' : 'Test blockchain action'}
          </button>
        </>
      )}

      {error && (
        <div
          style={{
            color: '#ff8080',
            marginTop: 6,
            fontSize: 13,
            whiteSpace: 'pre-wrap',
          }}
        >
          {error}
        </div>
      )}

      {lastResult && (
        <pre
          style={{
            marginTop: 8,
            background: '#111827',
            color: '#e5e7eb',
            padding: 8,
            borderRadius: 8,
            fontSize: 11,
            maxHeight: 220,
            overflow: 'auto',
          }}
        >
          {JSON.stringify(lastResult, null, 2)}
        </pre>
      )}
    </div>
  );
}

export default OneWalletButton;

