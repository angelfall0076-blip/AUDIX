# Native Android template

This is a Kotlin source template only. It is not a complete Android project. Once `npx cap add android` generates the Android project, move the plugin source into the app's Kotlin package, add the required Capacitor imports/registration, and implement the audio service.

The placeholder intentionally contains no playback implementation. In the generated project, use Capacitor's `JSObject` (`com.getcapacitor.JSObject`) for the result object and register the plugin using the version-appropriate Capacitor plugin registration mechanism.
