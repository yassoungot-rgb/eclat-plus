# APK install fix v0.10.3

## Root cause (v0.10.2)
Sideload update failed because **v0.10.2 was signed with a different release keystore** than v0.9.0 / v0.10.1.
Android refuses updates when the signing certificate changes (`INSTALL_FAILED_UPDATE_INCOMPATIBLE` / « Impossible d’installer cette version »).

The v0.10.2 worktree regenerated `credentials/eclat-plus-release.keystore` instead of reusing the previous durable key.

APK zip integrity, package id (`ci.eclatplus.mobile`), minSdk 24, ABI set, and versionCode (6 > 5) were all fine.

## Fix
- Persist durable keystore for subsequent builds
- Re-sign with **v1 + v2 + v3** after Gradle
- Bump to **0.10.3** / versionCode **7**

## Install steps (required once)
1. Désinstaller l’ancienne app **ECLAT-PLUS** sur le téléphone
2. Télécharger l’APK v0.10.3
3. Autoriser l’installation depuis des sources inconnues si demandé
4. Installer le nouvel APK
