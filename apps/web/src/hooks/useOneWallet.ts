// apps/web/src/hooks/useOneWallet.ts
import { useState, useCallback } from 'react';
import type { Wallet, WalletWithFeatures, WalletAccount } from '@wallet-standard/core';
import { getWallets } from '@wallet-standard/core';
import { Transaction } from '@onelabs/sui/transactions';
import { onechainClient } from '../lib/onechainClient';

const ONECHAIN_CHAIN = process.env.NEXT_PUBLIC_ONECHAIN_NETWORK || 'onechain:testnet';
const GAS_COIN_TYPE = process.env.NEXT_PUBLIC_ONECHAIN_GAS_COIN || '0x2::oct::OCT';

// Small helper type so TS stops shouting
type SuiWalletFeatures = {
  'standard:connect'?: {
    version: string;
    connect: () => Promise<{ accounts: WalletAccount[] }>;
  };
  'sui:signAndExecuteTransactionBlock'?: {
    version: string;
    signAndExecuteTransactionBlock: (input: {
      transactionBlock: any; // Transaction
      account: WalletAccount;
      chain: string;
      options?: Record<string, any>;
    }) => Promise<any>;
  };
};

type SuiWallet = WalletWithFeatures<SuiWalletFeatures>;

export function useOneWallet() {
  const [wallet, setWallet] = useState<SuiWallet | null>(null);
  const [account, setAccount] = useState<WalletAccount | null>(null);
  const [connecting, setConnecting] = useState(false);

  const connect = useCallback(async () => {
    setConnecting(true);
    try {
      const { get } = getWallets();
      const availableWallets = get(); // array of Wallets

      // Find OneWallet by name or supported chain
      const maybeWallet = availableWallets.find((w: Wallet) => {
        const chains = (w.chains || []) as string[];
        const name = (w as any).name?.toLowerCase?.() || '';
        return name.includes('onewallet') || chains.includes(ONECHAIN_CHAIN);
      }) as SuiWallet | undefined;

      if (!maybeWallet) {
        throw new Error(
          'OneWallet not detected. Make sure the OneWallet browser extension is installed and on OneChain testnet.',
        );
      }

      const connectFeature = maybeWallet.features['standard:connect'];
      if (!connectFeature) {
        throw new Error('Wallet does not support standard:connect (wallet-standard).');
      }

      const { accounts } = await connectFeature.connect();
      const firstAccount = accounts[0];
      if (!firstAccount) {
        throw new Error('No accounts returned from wallet.');
      }

      setWallet(maybeWallet);
      setAccount(firstAccount);

      return { wallet: maybeWallet, account: firstAccount };
    } finally {
      setConnecting(false);
    }
  }, []);

  // Example tx: send a small OCT transfer to yourself (account.address).
  const sendTestTx = useCallback(
    async (amountOCT: number = 0.001) => {
      if (!wallet || !account) {
        throw new Error('Connect OneWallet first.');
      }

      const signAndExecFeature = wallet.features['sui:signAndExecuteTransactionBlock'];
      if (!signAndExecFeature) {
        throw new Error(
          'Wallet does not support sui:signAndExecuteTransactionBlock (Sui/OneChain wallet standard feature).',
        );
      }

      // Build a basic PTB using Transaction builder
      const tx = new Transaction();

      // Simple OCT transfer: you may replace this with your own Move call later
      // This assumes a transfer-like function, or you can just do a coin split+transfer if you know the object IDs.
      // For hackathon demo, it's enough that a transaction is built and signed.
      const OCT_DECIMALS = 9; // typical for Sui-style coins; adjust if docs say otherwise
      const rawAmount = BigInt(Math.floor(amountOCT * 10 ** OCT_DECIMALS));

      // (Minimal demo) - request some coins and set gas payment, like the RWA example
      const coins = await onechainClient.getCoins({
        owner: account.address,
        coinType: GAS_COIN_TYPE,
      });

      if (!coins.data.length) {
        throw new Error('No OCT coins found. Fund this address from the OneChain faucet.');
      }

      // Use the first coin as both gas and payment input (simple demo)
      const primaryCoin = coins.data[0];

      // Set gas payment explicitly (pattern from the RWA marketplace example). :contentReference[oaicite:5]{index=5}
      tx.setGasPayment(
        coins.data.map((coin) => ({
          objectId: coin.coinObjectId,
          version: coin.version,
          digest: coin.digest,
        })),
      );
      tx.setGasOwner(account.address);

      // Very basic transfer-style moveCall example (you can adjust to your own Move module later):
      // tx.moveCall({
      //   target: `${YOUR_PACKAGE_ID}::your_module::your_fn`,
      //   arguments: [tx.pure(primaryCoin.coinObjectId), tx.pure(account.address), tx.pure(rawAmount)],
      //   typeArguments: [GAS_COIN_TYPE],
      // });

      // For now, just build so gas info is resolved (again, pattern from the RWA project).
      await tx.build({ client: onechainClient });

      // Ask OneWallet to sign + execute this transaction
      const result = await signAndExecFeature.signAndExecuteTransactionBlock({
        transactionBlock: tx,
        account,
        chain: ONECHAIN_CHAIN,
        options: {
          showInput: true,
          showEffects: true,
          showEvents: true,
          showObjectChanges: true,
          showBalanceChanges: true,
        },
      });

      return result;
    },
    [wallet, account],
  );

  return {
    wallet,
    account,
    connecting,
    connect,
    sendTestTx,
  };
}

