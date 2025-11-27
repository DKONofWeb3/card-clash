import SafeQueue from '@/components/SafeQueue';
import { OneWalletButton } from '@/components/OneWalletButton';

export default function Page() {
  return (
    <div>
       <OneWalletButton />
      <main className="min-h-[100dvh] p-6 text-white">
        <SafeQueue />
      </main>
    </div>
  );
}

