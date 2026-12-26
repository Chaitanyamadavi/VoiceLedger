#!/usr/bin/env bash
# Build a self-contained personal test APK with the Expo template's debug signature.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -z "${ANDROID_HOME:-}" && -d .expo/android-sdk ]]; then
  export ANDROID_HOME="$PWD/.expo/android-sdk"
  export GRADLE_USER_HOME="${GRADLE_USER_HOME:-$PWD/.expo/gradle}"
fi
if [[ -z "${JAVA_HOME:-}" && -d .expo/jdk ]]; then
  export JAVA_HOME="$PWD/.expo/jdk"
fi
if [[ -n "${JAVA_HOME:-}" ]]; then
  export PATH="$JAVA_HOME/bin:$PATH"
fi
: "${ANDROID_HOME:?Set ANDROID_HOME to the Android SDK}"
export NODE_ENV=production
export JAVA_TOOL_OPTIONS="${JAVA_TOOL_OPTIONS:-} -XX:ActiveProcessorCount=2"
export CMAKE_BUILD_PARALLEL_LEVEL=1
if [[ ! -f android/gradlew ]]; then
  npx @expo/agent-cli prebuild -p android --no-install
fi
(
  cd android
  ./gradlew --no-daemon --max-workers=1 --no-parallel --init-script ../scripts/android-memory.gradle \
    '-Dorg.gradle.jvmargs=-Xmx1550m -XX:MaxMetaspaceSize=900m -XX:ActiveProcessorCount=2 -Dfile.encoding=UTF-8' \
    -Pkotlin.compiler.execution.strategy=in-process \
    -PreactNativeArchitectures="${ABIS:-arm64-v8a,x86_64}" \
    -Pandroid.enableMinifyInReleaseBuilds=false -Pandroid.enableShrinkResourcesInReleaseBuilds=false \
    -Djava.net.preferIPv4Stack=true -Dorg.gradle.internal.http.connectionTimeout=90000 \
    -Dorg.gradle.internal.http.socketTimeout=90000 :app:assembleRelease -x lint -x test
)
apk=android/app/build/outputs/apk/release/app-release.apk
"$ANDROID_HOME/build-tools/37.0.0/apksigner" verify --verbose "$apk"
mkdir -p dist
cp "$apk" dist/VoiceLedger.apk
sha256sum dist/VoiceLedger.apk
