package app.whatif.studio;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public final class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(WhatIfProvider.class);
        registerPlugin(WhatIfLink.class);
        super.onCreate(savedInstanceState);
    }

    @Override protected void onNewIntent(Intent intent) {
        // Capacitor dispatches here on both cold launch and subsequent scans.
        super.onNewIntent(PairActivity.takeLink(intent));
    }
}
