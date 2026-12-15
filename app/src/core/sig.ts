import { getBase58Decoder } from '@solana/kit'

// Mobile Wallet Adapter hands signatures back as bytes; explorers want base58 text.
export function sigText(sig: Uint8Array | number[] | string): string {
  if (typeof sig === 'string') return sig
  return getBase58Decoder().decode(sig instanceof Uint8Array ? sig : Uint8Array.from(sig))
}
