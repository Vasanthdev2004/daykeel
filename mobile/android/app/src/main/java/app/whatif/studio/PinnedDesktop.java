package app.whatif.studio;

import java.net.Proxy;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;
import okhttp3.Authenticator;
import okhttp3.Call;
import okhttp3.ConnectionPool;
import okhttp3.ConnectionSpec;
import okhttp3.CookieJar;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Protocol;
import okhttp3.Request;
import okhttp3.RequestBody;

/** A single-use, pinned TLS connection. No global trust settings or saved session. */
public final class PinnedDesktop {
    static final int LIMIT = 12 * 1024 * 1024;
    private static final Pattern HOST = Pattern.compile(
        "([1-9][0-9]{0,2})\\.(0|[1-9][0-9]{0,2})\\.(0|[1-9][0-9]{0,2})\\.(0|[1-9][0-9]{0,2}):([1-9][0-9]{3,4})");
    private static final Pattern HEX = Pattern.compile("[0-9a-f]{64}");

    private PinnedDesktop() {}

    static boolean privateEndpoint(String host) {
        if (host == null) return false;
        var match = HOST.matcher(host);
        if (!match.matches()) return false;
        int first = Integer.parseInt(match.group(1));
        int second = Integer.parseInt(match.group(2));
        int port = Integer.parseInt(match.group(5));
        return (first == 10 || first == 172 && second >= 16 && second <= 31 ||
                first == 192 && second == 168) &&
            second <= 255 && Integer.parseInt(match.group(3)) <= 255 &&
            Integer.parseInt(match.group(4)) <= 255 && port >= 1024 && port <= 65535;
    }

    static int timeout(String action) {
        return switch (action) {
            case "pair" -> 65;
            case "generate" -> 100;
            case "sync", "write", "rates", "disconnect" -> 15;
            default -> throw new IllegalArgumentException();
        };
    }

    static Call open(String host, String pin, String token, String action, String body)
            throws GeneralSecurityException {
        int seconds = timeout(action);
        if (!privateEndpoint(host) || !HEX.matcher(token).matches() || body.length() > LIMIT) {
            throw new IllegalArgumentException();
        }
        byte[] payload = body.getBytes(StandardCharsets.UTF_8);
        if (payload.length > LIMIT) throw new IllegalArgumentException();
        Request request = new Request.Builder()
            .url("https://" + host + "/" + action)
            .header("Authorization", "Bearer " + token)
            .header("Accept-Encoding", "identity")
            .post(RequestBody.create(payload, MediaType.get("application/json")))
            .build();
        return client(pin, seconds).newCall(request);
    }

    static OkHttpClient client(String pin, int seconds) throws GeneralSecurityException {
        LeafTrust trust = new LeafTrust(pin);
        SSLContext tls = SSLContext.getInstance("TLS");
        tls.init(null, new TrustManager[]{trust}, null);
        // Leave the built-in SAN hostname verifier in place. Even two addresses
        // on the same computer require their own valid IP subjectAltNames.
        return new OkHttpClient.Builder()
            .sslSocketFactory(tls.getSocketFactory(), trust)
            .connectionSpecs(Collections.singletonList(ConnectionSpec.RESTRICTED_TLS))
            .protocols(Collections.singletonList(Protocol.HTTP_1_1))
            .connectionPool(new ConnectionPool(0, 1, TimeUnit.SECONDS))
            .proxy(Proxy.NO_PROXY)
            .authenticator(Authenticator.NONE)
            .proxyAuthenticator(Authenticator.NONE)
            .cookieJar(CookieJar.NO_COOKIES)
            .followRedirects(false)
            .followSslRedirects(false)
            .retryOnConnectionFailure(false)
            .callTimeout(seconds, TimeUnit.SECONDS)
            .connectTimeout(10, TimeUnit.SECONDS)
            .writeTimeout(seconds, TimeUnit.SECONDS)
            .readTimeout(seconds, TimeUnit.SECONDS)
            .build();
    }

    public static final class LeafTrust implements X509TrustManager {
        private final byte[] expected = new byte[32];

        LeafTrust(String pin) {
            if (!HEX.matcher(pin).matches()) throw new IllegalArgumentException();
            for (int i = 0; i < expected.length; i++) {
                expected[i] = (byte) Integer.parseInt(pin.substring(2 * i, 2 * i + 2), 16);
            }
        }

        @Override public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }

        @Override public void checkClientTrusted(X509Certificate[] chain, String authType)
                throws CertificateException {
            throw new CertificateException("Client certificates are not used");
        }

        @Override public void checkServerTrusted(X509Certificate[] chain, String authType)
                throws CertificateException {
            if (chain == null || chain.length != 1 || chain[0] == null) throw new CertificateException();
            X509Certificate leaf = chain[0];
            try {
                byte[] actual = MessageDigest.getInstance("SHA-256").digest(leaf.getEncoded());
                List<String> purposes = leaf.getExtendedKeyUsage();
                boolean[] usage = leaf.getKeyUsage();
                if (!MessageDigest.isEqual(expected, actual) ||
                        leaf.getBasicConstraints() >= 0 || leaf.hasUnsupportedCriticalExtension() ||
                        (purposes != null && !purposes.contains("1.3.6.1.5.5.7.3.1")) ||
                        (usage != null && !usage[0]) ||
                        !leaf.getIssuerX500Principal().equals(leaf.getSubjectX500Principal())) {
                    throw new CertificateException();
                }
                leaf.checkValidity();
                leaf.verify(leaf.getPublicKey());
            } catch (GeneralSecurityException failure) {
                throw new CertificateException("Desktop certificate rejected", failure);
            }
        }

        // Android's X509TrustManagerExtensions also uses this overload.
        public List<X509Certificate> checkServerTrusted(X509Certificate[] chain, String authType, String host)
                throws CertificateException {
            checkServerTrusted(chain, authType);
            return Collections.singletonList(chain[0]);
        }
    }
}
