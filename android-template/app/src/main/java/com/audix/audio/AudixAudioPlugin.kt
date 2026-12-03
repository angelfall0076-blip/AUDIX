package com.audix.audio

import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.JSObject
import com.getcapacitor.annotation.CapacitorPlugin

/** Phase 1 native bridge placeholder. Register this plugin in the generated Android app
 * after the Capacitor Android project has been created. Audio methods are intentionally
 * not implemented until the native playback/DSP pipeline is added and tested. */
@CapacitorPlugin(name = "AudixAudio")
class AudixAudioPlugin : Plugin() {
    @PluginMethod
    fun getEngineStatus(call: PluginCall) {
        val result = JSObject()
        result.put("status", "scaffold")
        result.put("message", "Native audio engine is planned for Phase 2/3")
        call.resolve(result)
    }
}
