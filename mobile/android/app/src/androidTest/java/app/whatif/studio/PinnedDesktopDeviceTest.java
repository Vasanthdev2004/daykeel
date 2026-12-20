package app.whatif.studio;

import static org.junit.Assert.*;
import static org.junit.Assume.assumeTrue;

import android.os.Build;
import android.os.Bundle;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import javax.net.ssl.SSLHandshakeException;
import okhttp3.Response;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;

/**
 * Optional emulator test of Android's real TLS stack. Use only with the
 * synthetic loopback pairing fixture, passing its host, pin and token via
 * instrumentation arguments. No account, paid request or real LAN needed.
 */
@RunWith(AndroidJUnit4.class)
public class PinnedDesktopDeviceTest {
    private String host, pin, token;

    private String post(String action, JSONObject body, int status) throws Exception {
        try (Response response = PinnedDesktop.open(host, pin, token, action, body.toString()).execute()) {
            assertEquals(status, response.code());
            return response.body().string();
        }
    }

    @Test public void pairsOnlyWithPinnedFixtureAndChecksRevisions() throws Exception {
        Bundle args = InstrumentationRegistry.getArguments();
        host = args.getString("host", "");
        assumeTrue(Build.HARDWARE.equals("ranchu") && host.matches("10\\.0\\.2\\.2:\\d{4,5}"));
        pin = args.getString("pin");
        token = args.getString("token");
        JSONObject consent = new JSONObject().put("code", "123456").put("protocol", 4);
        String incorrect = (pin.charAt(0) == '0' ? "1" : "0") + pin.substring(1);
        try (Response unexpected = PinnedDesktop.open(host, incorrect, token, "pair", consent.toString()).execute()) {
            fail("TLS accepted an incorrect pin");
        } catch (SSLHandshakeException expected) {
            // No HTTP data should have reached the server. The single-use invite still works.
        }
        JSONObject grant = new JSONObject(post("pair", consent, 200));
        assertEquals(4, grant.getInt("protocol"));
        post("pair", consent, 401);
        token = grant.getString("token");
        try {
            JSONObject sync = new JSONObject().put("revision", -1);
            JSONObject state = new JSONObject(post("sync", sync, 200));
            int revision = state.getInt("revision");
            String store = state.getString("store");
            assertTrue(store.contains("Studio"));
            post("sync", new JSONObject().put("revision", revision), 204);
            // Insignificant whitespace gives us a distinct, still-valid serialized store.
            JSONObject write = new JSONObject().put("revision", revision).put("store", store + " ");
            JSONObject saved = new JSONObject(post("write", write, 200));
            assertTrue(saved.getInt("revision") > revision);
            post("write", write, 409);
            JSONObject updated = new JSONObject(post("sync", sync, 200));
            assertEquals(updated.getInt("revision"), saved.getInt("revision"));
        } finally {
            post("disconnect", new JSONObject(), 200);
        }
    }
}
