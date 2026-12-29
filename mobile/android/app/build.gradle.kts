plugins {
    id("com.android.application")
    id("kotlin-android")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

// Release signing is supplied by the build operator. Never use debug keys for distribution.
val signingValues = listOf("BI_ANDROID_KEYSTORE_PATH", "BI_ANDROID_STORE_PASSWORD",
    "BI_ANDROID_KEY_ALIAS", "BI_ANDROID_KEY_PASSWORD").associateWith { System.getenv(it) }
val hasReleaseSigning = signingValues.values.all { !it.isNullOrBlank() }

android {
    namespace = "com.example.bi_sales_mobile"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = JavaVersion.VERSION_17.toString()
    }

    defaultConfig {
        // TODO: Specify your own unique Application ID (https://developer.android.com/studio/build/application-id.html).
        applicationId = "com.bharatinfotechs.bisales"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    signingConfigs {
        if (hasReleaseSigning) {
            create("release") {
                storeFile = file(signingValues.getValue("BI_ANDROID_KEYSTORE_PATH")!!)
                storePassword = signingValues.getValue("BI_ANDROID_STORE_PASSWORD")
                keyAlias = signingValues.getValue("BI_ANDROID_KEY_ALIAS")
                keyPassword = signingValues.getValue("BI_ANDROID_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            if (hasReleaseSigning) signingConfig = signingConfigs.getByName("release")
        }
    }
}

flutter {
    source = "../.."
}

// Fail release builds without operator-managed signing material.
gradle.taskGraph.whenReady {
    if (allTasks.any { it.project == project && it.name.contains("Release", ignoreCase = true) }) {
        require(hasReleaseSigning) { "Release signing requires BI_ANDROID_KEYSTORE_PATH, BI_ANDROID_STORE_PASSWORD, BI_ANDROID_KEY_ALIAS and BI_ANDROID_KEY_PASSWORD." }
        require(file(signingValues.getValue("BI_ANDROID_KEYSTORE_PATH")!!).isFile) { "Release keystore not found." }
    }
}
