plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }
android {
    namespace = "com.omarvita.tasi"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.omarvita.tasi"
        minSdk = 26
        targetSdk = 35
        versionCode = (System.getenv("APP_VERSION_CODE") ?: "1").toInt()
        versionName = System.getenv("APP_VERSION_NAME") ?: "0.1"
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    lint { abortOnError = true; checkReleaseBuilds = false }
}
kotlin { jvmToolchain(17) }
dependencies {
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.6.2")
    implementation("androidx.browser:browser:1.8.0")   // the helper above brings a newer one
    implementation("androidx.work:work-runtime:2.10.1")
    implementation("androidx.javascriptengine:javascriptengine:1.0.0")
    implementation("androidx.core:core:1.16.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}
