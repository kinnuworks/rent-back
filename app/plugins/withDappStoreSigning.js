// Signs release builds with our own dApp Store key instead of Expo's debug key.
// The keystore and its passwords live outside the repository: ~/.gradle/gradle.properties
// (dappKeystorePath, dappKeystorePwd, dappKeyPwd) or the environment (DAPP_KEYSTORE_PATH, ...).
// With neither set, the release build falls back to the debug key, so anyone can still build from source.
const { withAppBuildGradle } = require('expo/config-plugins')

const SIGNING = `
    dappStore {
      def keystorePath = findProperty("dappKeystorePath") ?: System.getenv("DAPP_KEYSTORE_PATH")
      if (keystorePath) {
        storeFile file(keystorePath)
        storePassword findProperty("dappKeystorePwd") ?: System.getenv("DAPP_KEYSTORE_PWD")
        keyAlias "rent-back"
        keyPassword findProperty("dappKeyPwd") ?: System.getenv("DAPP_KEY_PWD")
      }
    }`

module.exports = function withDappStoreSigning(config) {
  return withAppBuildGradle(config, (c) => {
    let g = c.modResults.contents
    if (!g.includes('dappStore {')) {
      g = g.replace(/signingConfigs\s*\{/, (m) => m + SIGNING)
      g = g.replace(
        /(release\s*\{[^}]*?)signingConfig signingConfigs\.debug/,
        '$1signingConfig ((findProperty("dappKeystorePath") ?: System.getenv("DAPP_KEYSTORE_PATH")) ? signingConfigs.dappStore : signingConfigs.debug)',
      )
    }
    c.modResults.contents = g
    return c
  })
}
