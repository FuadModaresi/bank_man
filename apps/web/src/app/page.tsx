import { WebUnsupportedSmsBridge } from '@bank-manager/core';

export default async function WebFoundationPage() {
  const smsBridge = new WebUnsupportedSmsBridge();
  const capabilities = await smsBridge.getCapabilities();

  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="text-2xl font-semibold">Bank Manager — فاز ۱ (زیرساخت)</h1>
      <p className="mt-3 text-sm text-neutral-600">{capabilities.message}</p>
    </main>
  );
}
