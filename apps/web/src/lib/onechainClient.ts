// apps/web/src/lib/onechainClient.ts
import { SuiClient } from '@onelabs/sui/client';

const RPC_URL =
  process.env.NEXT_PUBLIC_ONECHAIN_RPC_URL || 'https://rpc-testnet.onelabs.cc:443';

export const onechainClient = new SuiClient({ url: RPC_URL });

