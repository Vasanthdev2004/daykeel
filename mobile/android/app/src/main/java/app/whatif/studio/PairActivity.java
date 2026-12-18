package app.whatif.studio;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

/** Transient QR entry point. Only the normal launcher intent goes into task history. */
public final class PairActivity extends Activity {
    // Both activities run on the same main thread. A process restart drops the invite.
    private static Uri pending;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        Intent intent = getIntent();
        String link = intent.getDataString();
        if (Intent.ACTION_VIEW.equals(intent.getAction()) && link != null &&
                link.length() <= 320 && link.startsWith("whatif://pair#")) {
            pending = intent.getData();
            startActivity(Intent.makeMainActivity(new ComponentName(this, MainActivity.class))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        }
        finish();
    }

    static Intent takeLink(Intent launch) {
        if (pending == null) return launch;
        Intent link = new Intent(Intent.ACTION_VIEW, pending);
        pending = null;
        return link;
    }
}
