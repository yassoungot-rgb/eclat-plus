#!/usr/bin/env bash
# Build APK release installable (sideload) — ECLAT-PLUS mobile
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
# pnpm + Expo embed: Expo CLI résout metro depuis son package isolé
MONOREPO_ROOT="$(cd "$ROOT/../.." && pwd)"
export NODE_PATH="${MONOREPO_ROOT}/node_modules${NODE_PATH:+:$NODE_PATH}"
export NODE_ENV="${NODE_ENV:-production}"
export CI=1

if [[ -z "${EXPO_PUBLIC_API_URL:-}" ]]; then
  echo "EXPO_PUBLIC_API_URL non défini — défaut LAN émulateur Android (10.0.2.2)."
  echo "Sur téléphone physique : export EXPO_PUBLIC_API_URL=http://<IP-LAN>:3001/api/v1"
  export EXPO_PUBLIC_API_URL="http://10.0.2.2:3001/api/v1"
fi

echo "API URL build : $EXPO_PUBLIC_API_URL"

pnpm --filter @eclat-plus/shared build

# Keystore release local (gitignoré)
KEYSTORE_DIR="$ROOT/credentials"
KEYSTORE="$KEYSTORE_DIR/eclat-plus-release.keystore"
mkdir -p "$KEYSTORE_DIR"
if [[ ! -f "$KEYSTORE" ]]; then
  keytool -genkeypair -v \
    -storetype PKCS12 \
    -keystore "$KEYSTORE" \
    -alias eclatplus \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass eclatplus-dev \
    -keypass eclatplus-dev \
    -dname "CN=ECLAT-PLUS, OU=Mobile, O=ECLAT-PLUS, L=Abidjan, C=CI"
fi

npx expo prebuild --platform android --clean --non-interactive

# Gradle signing
cat > android/keystore.properties <<EOF
storePassword=eclatplus-dev
keyPassword=eclatplus-dev
keyAlias=eclatplus
storeFile=$KEYSTORE
EOF

python3 scripts/patch-android-signing.py

cd android
chmod +x gradlew
./gradlew assembleRelease --no-daemon

APK="$(find app/build/outputs/apk/release -name '*.apk' | head -1)"
echo "APK généré : $ROOT/android/$APK"
echo "$ROOT/android/$APK"
