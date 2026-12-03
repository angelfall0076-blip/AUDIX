package com.audix.music;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import com.audix.audio.AudixAudioPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AudixAudioPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
