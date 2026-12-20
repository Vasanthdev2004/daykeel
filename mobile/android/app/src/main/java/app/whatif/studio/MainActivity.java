package app.whatif.studio;

import android.content.Intent;
import android.os.Bundle;
import android.os.Environment;
import com.getcapacitor.BridgeActivity;
import java.io.File;

public final class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // The WebView camera chooser writes JPEGs to this app's own Pictures
        // directory. Leave a capture in flight alone during activity restore.
        if (savedInstanceState == null) clearPreviousCaptures();
        registerPlugin(WhatIfProvider.class);
        registerPlugin(WhatIfLink.class);
        super.onCreate(savedInstanceState);
    }

    private void clearPreviousCaptures() {
        File pictures = getExternalFilesDir(Environment.DIRECTORY_PICTURES);
        if (pictures == null) return;
        File[] photos = pictures.listFiles((dir, name) ->
            name.matches("JPEG_[0-9]{8}_[0-9]{6}_[0-9]+\\.jpg"));
        if (photos == null) return;
        for (File photo : photos) {
            if (photo.isFile()) photo.delete();
        }
    }

    @Override protected void onNewIntent(Intent intent) {
        // Capacitor dispatches here on both cold launch and subsequent scans.
        super.onNewIntent(PairActivity.takeLink(intent));
    }
}
