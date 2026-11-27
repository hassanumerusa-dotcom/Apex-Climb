#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ANDROID_DIR="$ROOT_DIR/android"
BUILD_DIR="$ANDROID_DIR/build"
SDK_DIR="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/opt/android-sdk}}"
BUILD_TOOLS="${BUILD_TOOLS:-$(ls -d "$SDK_DIR/build-tools"/34.* 2>/dev/null | sort -V | tail -n 1)}"
if [ -z "$BUILD_TOOLS" ]; then
  BUILD_TOOLS="$SDK_DIR/build-tools/34.0.0"
fi
PLATFORM_JAR="$SDK_DIR/platforms/android-34/android.jar"

rm -rf "$BUILD_DIR"
mkdir -p "$BUILD_DIR/gen" "$BUILD_DIR/classes" "$BUILD_DIR/dex" "$ANDROID_DIR/assets/www"

# Copy built web bundle into Android assets/www (excluding raw 18MB originals; keeping optimized driver assets)
rm -rf "$ANDROID_DIR/assets/www"
mkdir -p "$ANDROID_DIR/assets/www"
cp -r "$ROOT_DIR/dist/"* "$ANDROID_DIR/assets/www/"
rm -rf "$ANDROID_DIR/assets/www/assets/aistudio"

# Compile Android resources
"$BUILD_TOOLS/aapt2" compile --dir "$ANDROID_DIR/res" -o "$BUILD_DIR/res.zip"

# Link resources, manifest, and assets
"$BUILD_TOOLS/aapt2" link \
  -o "$BUILD_DIR/unaligned.apk" \
  -I "$PLATFORM_JAR" \
  --manifest "$ANDROID_DIR/AndroidManifest.xml" \
  -A "$ANDROID_DIR/assets" \
  --java "$BUILD_DIR/gen" \
  "$BUILD_DIR/res.zip" \
  --auto-add-overlay

# Compile Java sources
JAVA_FILES=$(find "$ANDROID_DIR/src" "$BUILD_DIR/gen" -name "*.java")
javac -source 1.8 -target 1.8 -classpath "$PLATFORM_JAR" -d "$BUILD_DIR/classes" $JAVA_FILES

# Convert .class to classes.dex
CLASS_FILES=$(find "$BUILD_DIR/classes" -name "*.class")
"$BUILD_TOOLS/d8" --min-api 24 --lib "$PLATFORM_JAR" --output "$BUILD_DIR/dex" $CLASS_FILES

# Package classes.dex into APK
(cd "$BUILD_DIR/dex" && zip -q "$BUILD_DIR/unaligned.apk" classes.dex)

# Align APK
"$BUILD_TOOLS/zipalign" -f -p 4 "$BUILD_DIR/unaligned.apk" "$BUILD_DIR/aligned.apk"

# Generate signing keystore if missing
KEYSTORE="$ANDROID_DIR/apexclimb.keystore"
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair -noprompt \
    -keystore "$KEYSTORE" \
    -alias apexclimb \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -storepass apexclimb123 \
    -keypass apexclimb123 \
    -dname "CN=ApexClimb,OU=Games,O=ApexClimb,L=SanFrancisco,S=CA,C=US"
fi

# Sign APK directly to src/HillClimbGame.apk (v1 + v2 + v3 schemes)
"$BUILD_TOOLS/apksigner" sign \
  --v1-signing-enabled true \
  --v2-signing-enabled true \
  --v3-signing-enabled true \
  --ks "$KEYSTORE" \
  --ks-key-alias apexclimb \
  --ks-pass pass:apexclimb123 \
  --key-pass pass:apexclimb123 \
  --out "$ROOT_DIR/src/HillClimbGame.apk" \
  "$BUILD_DIR/aligned.apk"

# Verify final APK
"$BUILD_TOOLS/apksigner" verify --verbose "$ROOT_DIR/src/HillClimbGame.apk"
"$BUILD_TOOLS/aapt2" dump badging "$ROOT_DIR/src/HillClimbGame.apk" | head -n 15
ls -lh "$ROOT_DIR/src/HillClimbGame.apk"
