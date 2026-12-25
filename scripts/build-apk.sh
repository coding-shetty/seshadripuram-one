#!/bin/bash
# Builds the signed Android APK for the live server.
# The first run creates the signing key. The password is never shown or saved.
set -euo pipefail
cd "$(dirname "$0")/.."

API_URL="${API_BASE_URL:-https://seshadripuram-one-api.onrender.com}"
KEY="${ANDROID_KEYSTORE_PATH:-$HOME/seshadripuram-one-release.jks}"
OUT="${APK_OUTPUT:-$HOME/Desktop/Seshadripuram-One.apk}"
ALIAS="seshadripuram-one"
fail() { echo; echo "STOPPED: $1"; exit 1; }

command -v flutter >/dev/null || fail "Flutter was not found."
keytool -help >/dev/null 2>&1 || PATH="/Applications/Android Studio.app/Contents/jbr/Contents/Home/bin:$PATH"
keytool -help >/dev/null 2>&1 || fail "Java's keytool was not found. Install Android Studio."

if [ -f "$KEY" ]; then
  read -rsp "Type your APK password (nothing will appear): " PW; echo
else
  echo "Choose an APK password with at least 8 characters. Write it down and keep it safe."
  read -rsp "New password (nothing will appear): " PW; echo
  read -rsp "Type it again: " PW2; echo
  [ "$PW" = "$PW2" ] || fail "The two passwords are different. Run the command again."
  [ "${#PW}" -ge 8 ] || fail "The password is too short. Run the command again."
fi
export ANDROID_KEYSTORE_PASSWORD="$PW" ANDROID_KEY_PASSWORD="$PW"
export ANDROID_KEYSTORE_PATH="$KEY" ANDROID_KEY_ALIAS="$ALIAS"
unset PW PW2

if [ ! -f "$KEY" ]; then
  keytool -genkeypair -keystore "$KEY" -storetype PKCS12 -alias "$ALIAS" -keyalg RSA -keysize 2048 \
    -validity 10000 -dname "CN=Seshadripuram One" -storepass:env ANDROID_KEYSTORE_PASSWORD \
    >/dev/null 2>&1 || fail "The signing key could not be created."
  chmod 600 "$KEY"
  echo "Signing key created: $KEY"
fi
keytool -list -keystore "$KEY" -alias "$ALIAS" -storepass:env ANDROID_KEYSTORE_PASSWORD >/dev/null 2>&1 \
  || fail "That password does not open the signing key."

echo "Building the APK. This can take a few minutes..."
flutter build apk --release --target-platform android-arm,android-arm64 --dart-define=API_BASE_URL="$API_URL" \
  || fail "The build failed. Send a screenshot of the lines above."
cp build/app/outputs/flutter-apk/app-release.apk "$OUT"
echo
echo "APK READY: $OUT"
echo "Back up this file and its password in two safe places: $KEY"
