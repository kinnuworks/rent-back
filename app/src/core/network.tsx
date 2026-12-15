import { createContext, useContext } from 'react'

export const MAINNET_RPC = process.env.EXPO_PUBLIC_RPC_URL ?? 'https://api.mainnet-beta.solana.com'
export const DEVNET_RPC = 'https://api.devnet.solana.com'
export type Network = 'mainnet' | 'devnet'
export const NetworkContext = createContext<{ network: Network; setNetwork: (n: Network) => void }>({ network: 'mainnet', setNetwork: () => {} })
export const useNetwork = () => useContext(NetworkContext)
export const rpcFor = (n: Network) => (n === 'devnet' ? DEVNET_RPC : MAINNET_RPC)
