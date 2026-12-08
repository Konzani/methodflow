# MethodFlow AI Android (offline, Capacitor)

A standalone, offline-native Android build of the MethodFlow AI editor. All HTML/CSS/JS/fonts/assets are bundled in the APK; there is **no `server.url`** and no remote web server.

| | |
|---|---|
| App name | MethodFlow AI |
| Application ID | `org.alethevis.methodflow` |
| Version | 1.0.0 (versionCode 1) |
| minSdk / targetSdk / compileSdk | 26 / 37 / 37 |
| Runtime | Capacitor 9.1.1 + Android WebView |
| Web build | Next.js static export (`output: "export"`), editor route only |

## What works offline

- Opens directly into the editor (no marketing/auth/pricing screens).
- Built-in methodology templates and **on-device offline draft generation** from pasted text using deterministic design blueprints. This is not the cloud AI; the app labels it "Offline draft" and asks the user to verify every step.
- Full editing: nodes, decisions, phases, branches, palettes, page settings, undo/redo, auto-layout.
- Exports: PNG, SVG, PDF, Word (.docx), Mermaid, LaTeX/TikZ, JSON.
  - Exports are written to the app's Documents folder and opened in the Android share/save sheet via `@capacitor/filesystem` + `@capacitor/share` (WebView anchor downloads are unreliable).
- Local autosave in WebView storage; no account required.

## What is deliberately absent

Cloud AI generation, AI refinement, document upload parsing, cloud save/dashboard, share links and billing need the hosted web service. They are hidden/disabled in the offline build. This is a true offline edition, not a wrapper around the website.

## Prerequisites

- JDK 21: `C:\Users\konza\AppData\Local\Programs\jdk-21`
- Android SDK: `C:\Users\konza\AppData\Local\Android\Sdk` (platform/build-tools 37 installed by Gradle)
- Node 20+ and repo `node_modules`

## Rebuild

```powershell
cd C:\dev\methodflow
node scripts/build-mobile.mjs          # produces out/ (static editor only)
npx cap sync android                   # copies out/ into the native project
powershell -ExecutionPolicy Bypass -File scripts/build-android-release.ps1
```

On Windows, Gradle's file-lock listener can fail to bind a UDP port; this project sets `org.gradle.cache.locklistener.portRange=50000-55000`, `java.net.preferIPv4Stack=true`, and uses the extracted Gradle 9.8.2 binary directly if the wrapper stalls.

## Signing

- Keystore: `android/app/release-key.keystore` (RSA 4096, alias `methodflow`, 10,000 days)
- Secrets: repo-root `.env.signing` (gitignored). **Back this file and the keystore up now.** Losing them makes Play Store updates impossible without a new app listing.
- `android/app/build.gradle` reads `MF_KEYSTORE_PASSWORD`, `MF_KEY_ALIAS`, `MF_KEY_PASSWORD` from the environment loaded by `scripts/build-android-release.ps1`.
- Do not commit the keystore or `.env.signing`.

## Outputs

- Signed APK: `android/app/build/outputs/apk/release/app-release.apk`
- Play Store AAB: `android/app/build/outputs/bundle/release/app-release.aab`
- Store graphics: `store/play-icon-512.png`, `store/play-feature-1024x500.png`

Install on a connected device:

```powershell
adb install -r android\app\build\outputs\apk\release\app-release.apk
```

## Play Store checklist

1. Play Console → create app → package `org.alethevis.methodflow`.
2. Upload the **AAB** (not the APK); enroll in Play App Signing and keep the upload keystore.
3. Store listing: title "MethodFlow AI", short/full description, screenshots, 512 icon, 1024×500 feature graphic.
4. Data safety: no personal data collected, no data shared, no account; local diagrams stored on device only.
5. Privacy policy URL: `https://methodflow.alethevis.org/privacy` (hosted policy).
6. Content rating questionnaire, target audience, ads = no.
7. Internal testing track first, then production. Bump `versionCode` for every upload.
8. The app has `INTERNET` permission because Android WebView's local origin needs the standard WebView network stack; it makes no remote requests. If you want a hard guarantee, remove the permission in `AndroidManifest.xml` and test on-device before publishing.

## Known limitations

- The cloud AI/Pro features are not embedded; an offline on-device LLM is not included. The offline draft is a deterministic blueprint-based starter.
- The native app does not use Google Play Billing (no in-app purchases), which avoids Play's digital-goods billing requirements.
