# Publishing Rent Back to the Solana dApp Store

The release APK is signed with Rent Back's own release key, not Expo's debug key, through a config plugin ([app/plugins/withDappStoreSigning.js](../app/plugins/withDappStoreSigning.js)). The keystore and its passwords stay outside the repository, in `~/.gradle/gradle.properties` (`dappKeystorePath`, `dappKeystorePwd`, `dappKeyPwd`) or the environment (`DAPP_KEYSTORE_PATH`, `DAPP_KEYSTORE_PWD`, `DAPP_KEY_PWD`). Without them the build falls back to the debug key, so anyone can still build from source.

## Build and check the signature

```bash
cd app && npx expo prebuild -p android
(cd android && ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a)
"$ANDROID_HOME"/build-tools/<version>/apksigner verify --print-certs android/app/build/outputs/apk/release/app-release.apk
```

The certificate DN should read `CN=Rent Back, O=Rent Back`.

## Listing details

- Name: Rent Back
- Package: fun.rentback.app
- Category: Finance / Tools
- Short description: Dead tokens out, SOL back.
- Long description: Rent Back grades every token in your Solana wallet with Coingecko onchain data and sorts it into Close, Sell first or Keep. One approval closes the dead, spam and empty accounts and returns their deposits. For tokens you keep, it takes back the part of the deposit above today's lower rent minimum without touching the token. A home-screen widget shows the SOL waiting, and a lock-screen alert tells you when new spam lands. It never burns NFTs, the Seeker Genesis Token included.
- Assets, ready in [docs/dapp-store](dapp-store): `icon-512.png` (512 × 512), `banner-1200x600.png`, and four 1080 × 1920 screenshots of the real app (sample wallet graded, practice wallet graded, cleaned up with the Solscan link, a Seeker wallet looked up).

## Publish (owner only)

The publisher keypair and the App NFT belong to the owner and cost about 0.2 SOL at https://publish.solanamobile.com. Then:

```bash
npx @solana-mobile/dapp-store-cli@latest --apk-file app/android/app/build/outputs/apk/release/app-release.apk --keypair <publisher keypair path> --whats-new "First release"
```
