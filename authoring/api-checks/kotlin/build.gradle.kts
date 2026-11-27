// Decodes every shop API fixture with the generated Kotlin types of its document (implementation/android/.../api) on the
// JVM, without the Android SDK, and writes it back. Run: authoring/api-checks/kotlin/check.sh
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    kotlin("jvm") version "2.4.21"
    kotlin("plugin.serialization") version "2.4.21"
    application
}

repositories { mavenCentral() }

dependencies { implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.11.0") }

(findProperty("buildRoot") as String?)?.let { layout.buildDirectory.set(file(it)) }

java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
}

kotlin {
    compilerOptions { jvmTarget.set(JvmTarget.JVM_17) }
    sourceSets.main { kotlin.srcDir("../../../implementation/android/src/main/java") }
}

application { mainClass.set("CheckKt") }

tasks.named<JavaExec>("run") {
    args(file("../../../implementation/tests/fixtures/api/v1").absolutePath)
}
