# Flutter associate companion — source only

This directory is an **uncompiled native associate client starter**, not an APK or signed app. Flutter SDK, Android build tools, Xcode and physical devices were not available in the development environment. It calls the same BI Sales production APIs. It includes associate login, target counters, manual calling, classifications, notes, authorized mobile audio uploads and mandatory disposition. Managers, other staff roles, full lead history, follow-up scheduling, native push and native call recording use the web portal for now. Session cookie lives in memory; no local CRM database.

Generate the platform shell in a separate directory so the delivered source files stay intact:

```cmd
cd /d C:\CURRENT-PROJECTS
flutter doctor
flutter create --platforms=android,ios --project-name bi_sales_mobile BISalesMobile
copy /Y BISales\mobile\pubspec.yaml BISalesMobile\pubspec.yaml
copy /Y BISales\mobile\lib\main.dart BISalesMobile\lib\main.dart
cd BISalesMobile
flutter pub get
flutter analyze
flutter run
```

Android: add `<uses-permission android:name="android.permission.INTERNET"/>` above `<application>` in `android/app/src/main/AndroidManifest.xml` if not already present. `tel:` launching needs a real device/available dialer. iOS builds require macOS/Xcode. Test login and call completion against a separate test database/account first. For distribution use your organization's signed release build; do not request installation of an unsigned APK. The web PWA is the immediate install route and needs no Flutter SDK.

## Android release signing

The manual GitHub Actions workflow **Signed BI Sales Android build** creates a
platform shell, runs Flutter analysis and builds an APK. It requires the
`mobile-release` GitHub environment with the following environment secrets.

- `BI_ANDROID_KEYSTORE_BASE64` — base64-encoded organization-owned keystore
- `BI_ANDROID_STORE_PASSWORD` — keystore password
- `BI_ANDROID_KEY_ALIAS` — release key alias
- `BI_ANDROID_KEY_PASSWORD` — key password

Protect the environment with required reviewers. Keep the keystore and passwords
outside Git. The release Gradle configuration rejects missing signing material.
The application ID is `com.bharatinfotechs.bisales`. Confirm this ID before the
first store release. The workflow artifact is available to authorized repository
users for seven days. Verify the signature and test on a physical Android device
before distribution.

## iOS release

Generate an iOS shell on macOS using Flutter and Xcode. Use your organization's
Apple Developer team, bundle identifier, distribution certificate and provisioning
profile. Archive and export through Xcode, then test on an authorized device.
The repository does not contain signing credentials or an iOS distribution build.
