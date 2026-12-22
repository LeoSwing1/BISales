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


## Customer entry and deployment origin

The associate desk includes **Add customer data** with phone, client name and notes.
Records are posted to the server. Calling eligibility is left unverified until reviewed in the web portal.

Build with the actual HTTPS portal origin, for example:

```sh
flutter run --dart-define=BI_SALES_ORIGIN=https://sales.example.com
flutter build apk --release --dart-define=BI_SALES_ORIGIN=https://sales.example.com
```

Run `flutter analyze` and configure release signing on a trusted Flutter build machine before distributing. The source has not been compiled or tested on a physical device in this environment.

The associate workspace also includes paginated customer search, customer
editing and tags, callback scheduling in IST, a notification inbox, availability
controls and optional Exotel click-to-call when the server enables it.
Provider timeouts leave an open record for supervisor reconciliation.
