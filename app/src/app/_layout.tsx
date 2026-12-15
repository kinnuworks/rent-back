import '../global.css'

import { useMemo, useState } from 'react'
import { Slot } from 'expo-router'
import { AppIdentity, createSolanaDevnet, createSolanaMainnet, MobileWalletProvider } from '@wallet-ui/react-native-kit'
import { MAINNET_RPC, NetworkContext, type Network } from '../core/network.tsx'

const identity: AppIdentity = { name: 'Rent Back' }

export default function Layout() {
  const [network, setNetwork] = useState<Network>('mainnet')
  const cluster = useMemo(() => (network === 'devnet' ? createSolanaDevnet() : createSolanaMainnet(MAINNET_RPC)), [network])
  return (
    <NetworkContext.Provider value={{ network, setNetwork }}>
      <MobileWalletProvider key={network} cluster={cluster} identity={identity}>
        <Slot />
      </MobileWalletProvider>
    </NetworkContext.Provider>
  )
}
