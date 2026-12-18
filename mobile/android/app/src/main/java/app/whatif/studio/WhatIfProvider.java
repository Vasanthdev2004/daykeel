package app.whatif.studio;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;
import java.util.concurrent.*;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.HttpsURLConnection;

// The renderer chooses a provider ID, never a destination or auth header.
// All network paths, key decryption and redirect handling stay on this side.
@CapacitorPlugin(name = "WhatIfProvider")
public final class WhatIfProvider extends Plugin {
    private static final String ALIAS = "what-if.provider.v1";
    private static final int LIMIT = 4 * 1024 * 1024;
    private final ExecutorService workers = Executors.newFixedThreadPool(6);
    private final ConcurrentMap<String, HttpsURLConnection> active = new ConcurrentHashMap<>();
    private final java.util.Set<String> pending = ConcurrentHashMap.newKeySet();

    private static String base(String id) {
        return switch (id) {
            case "openai" -> "https://api.openai.com/v1";
            case "anthropic" -> "https://api.anthropic.com/v1";
            case "google" -> "https://generativelanguage.googleapis.com/v1beta/openai";
            case "openrouter" -> "https://openrouter.ai/api/v1";
            case "groq" -> "https://api.groq.com/openai/v1";
            case "mistral" -> "https://api.mistral.ai/v1";
            case "deepseek" -> "https://api.deepseek.com";
            case "xai" -> "https://api.x.ai/v1";
            default -> throw new IllegalArgumentException();
        };
    }

    private SharedPreferences store() {
        return getContext().getSharedPreferences(ALIAS, Context.MODE_PRIVATE);
    }

    private synchronized SecretKey aesKey() throws Exception {
        KeyStore keys = KeyStore.getInstance("AndroidKeyStore");
        keys.load(null);
        if (keys.containsAlias(ALIAS)) return (SecretKey) keys.getKey(ALIAS, null);
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return generator.generateKey();
    }

    private String read(String id) throws Exception {
        byte[] record = Base64.decode(store().getString(id, ""), Base64.NO_WRAP);
        if (record.length < 29) throw new IllegalStateException();
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, aesKey(), new GCMParameterSpec(128, record, 0, 12));
        cipher.updateAAD(id.getBytes(StandardCharsets.UTF_8));
        return new String(cipher.doFinal(record, 12, record.length - 12), StandardCharsets.UTF_8);
    }

    @PluginMethod public void keys(PluginCall call) {
        JSObject result = new JSObject();
        for (String id : store().getAll().keySet()) result.put(id, true);
        call.resolve(result);
    }

    @PluginMethod public void update(PluginCall call) {
        try {
            String id = call.getString("provider", "");
            base(id);
            SharedPreferences.Editor edit = store().edit();
            if (Boolean.TRUE.equals(call.getBoolean("remove"))) edit.remove(id);
            else {
                String value = call.getString("key", "");
                if (!value.matches("[!-~]{1,4096}")) throw new IllegalArgumentException();
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.ENCRYPT_MODE, aesKey());
                cipher.updateAAD(id.getBytes(StandardCharsets.UTF_8));
                byte[] encrypted = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
                byte[] nonce = cipher.getIV();
                if (nonce.length != 12) throw new IllegalStateException();
                byte[] record = Arrays.copyOf(nonce, nonce.length + encrypted.length);
                System.arraycopy(encrypted, 0, record, nonce.length, encrypted.length);
                edit.putString(id, Base64.encodeToString(record, Base64.NO_WRAP));
            }
            if (!edit.commit()) throw new IOException();
            call.resolve();
        } catch (Exception failure) { call.reject("Could not update the device key."); }
    }

    @PluginMethod public void cancel(PluginCall call) {
        String id = call.getString("id", "");
        pending.remove(id);
        HttpsURLConnection conn = active.remove(id);
        if (conn != null) conn.disconnect();
        call.resolve();
    }

    @PluginMethod public void request(PluginCall call) {
        String id = call.getString("id", "");
        if (!id.matches("[a-f0-9-]{36}") || pending.size() >= 8 || !pending.add(id)) {
            call.reject("Request unavailable.");
            return;
        }
        workers.execute(() -> run(call, id));
    }

    private void run(PluginCall call, String id) {
        HttpsURLConnection conn = null;
        try {
            String action = call.getString("action", "");
            String provider = call.getString("provider", "");
            boolean stream = action.equals("generate");
            boolean rates = action.equals("rates");
            boolean anthropic = provider.equals("anthropic");
            String endpoint;
            if (rates) {
                String query = call.getString("query", "");
                if (!query.matches("[A-Za-z0-9=&-]{1,160}")) throw new IllegalArgumentException();
                endpoint = "https://api.frankfurter.dev/v2/rates?" + query;
            } else {
                if (!stream && !action.equals("models")) throw new IllegalArgumentException();
                endpoint = base(provider) + (stream ? (anthropic ? "/messages" : "/chat/completions") : "/models");
            }
            conn = (HttpsURLConnection) new URL(endpoint).openConnection();
            active.put(id, conn);
            if (!pending.contains(id)) throw new InterruptedIOException();
            conn.setInstanceFollowRedirects(false);
            conn.setUseCaches(false);
            conn.setConnectTimeout(12000);
            conn.setReadTimeout(stream ? 45000 : 15000);
            if (!rates) {
                String key = stream ? null : call.getString("key");
                if (key == null) key = read(provider);
                if (!key.matches("[!-~]{1,4096}")) throw new IllegalArgumentException();
                if (anthropic) {
                    conn.setRequestProperty("x-api-key", key);
                    conn.setRequestProperty("anthropic-version", "2023-06-01");
                } else conn.setRequestProperty("Authorization", "Bearer " + key);
            }
            if (stream) {
                byte[] body = call.getString("body", "").getBytes(StandardCharsets.UTF_8);
                if (body.length > 65536) throw new IOException();
                conn.setRequestMethod("POST");
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json");
                conn.setFixedLengthStreamingMode(body.length);
                try (OutputStream output = conn.getOutputStream()) { output.write(body); }
            }
            JSObject result = new JSObject();
            int status = conn.getResponseCode();
            result.put("status", status);
            if (status == 200) {
                try (InputStream input = conn.getInputStream()) {
                    ByteArrayOutputStream data = new ByteArrayOutputStream();
                    byte[] buffer = new byte[8192];
                    int length, total = 0;
                    while ((length = input.read(buffer)) != -1) {
                        if (!pending.contains(id) || (total += length) > LIMIT) throw new IOException();
                        if (stream) {
                            JSObject event = new JSObject();
                            event.put("id", id);
                            event.put("bytes", Base64.encodeToString(buffer, 0, length, Base64.NO_WRAP));
                            notifyListeners("chunk", event);
                        } else data.write(buffer, 0, length);
                    }
                    if (!stream) result.put("text", data.toString("UTF-8"));
                }
            }
            call.resolve(result);
        } catch (Exception failure) { call.reject("Provider request failed."); }
        finally {
            pending.remove(id);
            active.remove(id);
            if (conn != null) conn.disconnect();
        }
    }

    @Override protected void handleOnDestroy() {
        pending.clear();
        for (HttpsURLConnection conn : active.values()) conn.disconnect();
        workers.shutdownNow();
        super.handleOnDestroy();
    }
}
