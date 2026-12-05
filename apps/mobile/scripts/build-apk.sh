#!/usr/bin/env bash
# Build APK release installable (sideload) — ECLAT-PLUS mobile
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$ANDROID_HOME/build-tools/35.0.0:$PATH"
# pnpm + Expo embed: Expo CLI résout metro depuis son package isolé
MONOREPO_ROOT="$(cd "$ROOT/../.." && pwd)"
export NODE_PATH="${MONOREPO_ROOT}/node_modules${NODE_PATH:+:$NODE_PATH}"
export NODE_ENV="${NODE_ENV:-production}"
export CI=1

if [[ -z "${EXPO_PUBLIC_API_URL:-}" ]]; then
  echo "EXPO_PUBLIC_API_URL non défini — défaut live GEST."
  export EXPO_PUBLIC_API_URL="https://eclat-plus.apps.grok.bot/api"
fi

echo "API URL build : $EXPO_PUBLIC_API_URL"

pnpm --filter @eclat-plus/shared build

# Keystore release — prefer durable path so successive builds keep the same signature.
KEYSTORE_DIR="$ROOT/credentials"
KEYSTORE="$KEYSTORE_DIR/eclat-plus-release.keystore"
mkdir -p "$KEYSTORE_DIR"

# Optional durable keystore (project store / CI secret file). Copy in if local missing.
DURABLE_KS="${ECLAT_PLUS_KEYSTORE:-}"
if [[ -z "$DURABLE_KS" ]]; then
  for candidate in \
    /cursor/stores/bc-77ab3cf6-bb4b-41d1-a932-7f3826090dea/media/eclat-plus-release.keystore \
    /cursor/stores/user/media/eclat-plus-release.keystore
  do
    if [[ -f "$candidate" ]]; then
      DURABLE_KS="$candidate"
      break
    fi
  done
fi

if [[ ! -f "$KEYSTORE" && -n "${DURABLE_KS}" && -f "$DURABLE_KS" ]]; then
  echo "Using durable keystore: $DURABLE_KS"
  cp -f "$DURABLE_KS" "$KEYSTORE"
fi

if [[ ! -f "$KEYSTORE" ]]; then
  echo "WARN: generating NEW release keystore — updates over previous sideloads will require uninstall."
  keytool -genkeypair -v \
    -storetype PKCS12 \
    -keystore "$KEYSTORE" \
    -alias eclatplus \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass eclatplus-dev \
    -keypass eclatplus-dev \
    -dname "CN=ECLAT-PLUS, OU=Mobile, O=ECLAT-PLUS, L=Abidjan, C=CI"
fi

# Keep durable copy in sync for next builds
if [[ -n "${DURABLE_KS}" ]]; then
  mkdir -p "$(dirname "$DURABLE_KS")"
  cp -f "$KEYSTORE" "$DURABLE_KS"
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

APK="$(find app/build/outputs/apk/release -name 'app-release.apk' | head -1)"
if [[ -z "$APK" ]]; then
  APK="$(find app/build/outputs/apk/release -name '*.apk' | head -1)"
fi
APK_ABS="$ROOT/android/$APK"
echo "APK gradle : $APK_ABS"

# Re-sign with v1+v2 for broader Android install compatibility (some devices reject v2-only).
APKSIGNER="$(command -v apksigner || true)"
if [[ -z "$APKSIGNER" ]]; then
  APKSIGNER="$(find "$ANDROID_HOME/build-tools" -name apksigner 2>/dev/null | sort -V | tail -1 || true)"
fi
ZIPALIGN="$(command -v zipalign || true)"
if [[ -z "$ZIPALIGN" ]]; then
  ZIPALIGN="$(find "$ANDROID_HOME/build-tools" -name zipalign 2>/dev/null | sort -V | tail -1 || true)"
fi

if [[ -n "$APKSIGNER" && -n "$ZIPALIGN" ]]; then
  UNSIGNED="${APK_ABS%.apk}-aligned.apk"
  SIGNED="${APK_ABS%.apk}-v1v2.apk"
  rm -f "$UNSIGNED" "$SIGNED"
  "$ZIPALIGN" -f -p 4 "$APK_ABS" "$UNSIGNED"
  "$APKSIGNER" sign \
    --ks "$KEYSTORE" \
    --ks-key-alias eclatplus \
    --ks-pass pass:eclatplus-dev \
    --key-pass pass:eclatplus-dev \
    --v1-signing-enabled true \
    --v2-signing-enabled true \
    --v3-signing-enabled true \
    --out "$SIGNED" \
    "$UNSIGNED"
  "$APKSIGNER" verify --verbose "$SIGNED"
  cp -f "$SIGNED" "$APK_ABS"
  rm -f "$UNSIGNED" "$SIGNED"
  echo "APK re-signed (v1+v2+v3): $APK_ABS"
else
  echo "WARN: apksigner/zipalign missing — shipping Gradle-signed APK as-is"
fi

echo "APK généré : $APK_ABS"
echo "$APK_ABS"
