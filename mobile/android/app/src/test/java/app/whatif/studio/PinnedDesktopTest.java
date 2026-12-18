package app.whatif.studio;

import static org.junit.Assert.*;

import java.net.Proxy;
import java.security.MessageDigest;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.HexFormat;
import java.util.List;
import okhttp3.ConnectionSpec;
import okhttp3.CookieJar;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.tls.HeldCertificate;
import org.junit.Test;

public class PinnedDesktopTest {
    private static final String PIN = "d".repeat(64);
    private static final String TOKEN = "a".repeat(64);
    private static final String DESTINATION = "10.0.2.2:41234";

    @Test public void canonicalPrivateAddressesOnly() {
        for (String s : List.of("192.168.1.2:1024", "10.11.12.13:65535",
                "172.16.0.3:8080", "172.31.255.1:5000", DESTINATION)) {
            assertTrue(s, PinnedDesktop.privateEndpoint(s));
        }
        for (String s : List.of("10.0.2.2:443", "10.0.2.2:01024", "10.0.2.2:65536", "10.0.2.2:1023",
                "10.0.2.2:8000/x", "10.0.2.2:8000?next=1", "10.0.2.2:8000@other", "10.0.2.2:8888#",
                "10.0.2.02:8080", "10.0.2.256:5000", "10.0.2.2", "10.0.2:8000", "10.0.2.2:8000\n",
                "172.15.4.1:4000", "172.32.0.3:4000", "192.169.1.2:4000", "127.0.0.1:3000",
                "169.254.0.1:7000", "127.1:4000", "example.invalid:9000", "[::1]:3000",
                "https://10.0.2.2:4000", "10.0.2.2.test:4000", "10.0.2.2%00:4000", "1.1.1.1:8400")) {
            assertFalse(s, PinnedDesktop.privateEndpoint(s));
        }
    }

    @Test public void restrictsActionsAndHeaders() throws Exception {
        for (String action : List.of("pair", "sync", "write", "generate", "rates", "disconnect")) {
            Request request = PinnedDesktop.open(DESTINATION, PIN, TOKEN, action, "{}").request();
            assertEquals("https://" + DESTINATION + "/" + action, request.url().toString());
            assertEquals("POST", request.method());
            assertEquals("application/json", request.body().contentType().toString());
            assertEquals("Bearer " + TOKEN, request.header("Authorization"));
            assertNull(request.header("Cookie"));
            assertNull(request.header("Origin"));
        }
        assertThrows(IllegalArgumentException.class,
            () -> PinnedDesktop.open(DESTINATION, PIN, TOKEN, "../login", "{}"));
        assertThrows(IllegalArgumentException.class,
            () -> PinnedDesktop.open(DESTINATION, PIN + "0", TOKEN, "sync", "{}"));
        assertThrows(IllegalArgumentException.class,
            () -> PinnedDesktop.open(DESTINATION, PIN, TOKEN + "\n", "pair", "{}"));
        assertThrows(IllegalArgumentException.class,
            () -> PinnedDesktop.open(DESTINATION, PIN, TOKEN, "write", "€".repeat(4200000)));
    }

    @Test public void isolatesTransportSettings() throws Exception {
        OkHttpClient client = PinnedDesktop.client(PIN, 15);
        assertEquals(Proxy.NO_PROXY, client.proxy());
        assertSame(CookieJar.NO_COOKIES, client.cookieJar());
        assertNull(client.cache());
        assertEquals(List.of(ConnectionSpec.RESTRICTED_TLS), client.connectionSpecs());
        assertFalse(client.followRedirects());
        assertFalse(client.followSslRedirects());
        assertFalse(client.retryOnConnectionFailure());
        assertEquals(15000, client.callTimeoutMillis());
        assertEquals(65, PinnedDesktop.timeout("pair"));
        assertEquals(100, PinnedDesktop.timeout("generate"));
        assertEquals(15, PinnedDesktop.timeout("sync"));
    }

    private static PinnedDesktop.LeafTrust trust(X509Certificate cert) throws Exception {
        byte[] hash = MessageDigest.getInstance("SHA-256").digest(cert.getEncoded());
        return new PinnedDesktop.LeafTrust(HexFormat.of().formatHex(hash));
    }

    @Test public void checksSelfSignedLeafAndFullFingerprint() throws Exception {
        HeldCertificate real = new HeldCertificate.Builder().addSubjectAlternativeName("10.0.2.2").build();
        X509Certificate leaf = real.certificate();
        var trusted = trust(leaf);
        trusted.checkServerTrusted(new X509Certificate[]{leaf}, "EC");
        var reissued = new HeldCertificate.Builder().keyPair(real.keyPair()).build().certificate();
        assertThrows(CertificateException.class,
            () -> trusted.checkServerTrusted(new X509Certificate[]{reissued}, "EC"));
        assertThrows(CertificateException.class,
            () -> trusted.checkServerTrusted(new X509Certificate[]{leaf, leaf}, "EC"));
        var expired = new HeldCertificate.Builder().validityInterval(1000, 3000).build().certificate();
        var ca = new HeldCertificate.Builder().certificateAuthority(1).build();
        var child = new HeldCertificate.Builder().signedBy(ca).build().certificate();
        for (var bad : List.of(expired, ca.certificate(), child)) {
            assertThrows(CertificateException.class,
                () -> trust(bad).checkServerTrusted(new X509Certificate[]{bad}, "EC"));
        }
    }
}
