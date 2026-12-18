package app.whatif.studio;

import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;
import okhttp3.Call;
import okhttp3.Response;

@CapacitorPlugin(name = "WhatIfLink")
public final class WhatIfLink extends Plugin {
    private static final Pattern ID = Pattern.compile(
        "[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}");
    private final ExecutorService workers = Executors.newFixedThreadPool(4);
    private final ConcurrentMap<String, Call> active = new ConcurrentHashMap<>();

    @PluginMethod public void request(PluginCall plugin) {
        String id = plugin.getString("id", "");
        String action = plugin.getString("action", "");
        if (!ID.matcher(id).matches() || active.size() >= 8 || workers.isShutdown()) {
            plugin.reject("Invalid or busy desktop connection.");
            return;
        }
        try {
            Call request = PinnedDesktop.open(plugin.getString("host", ""), plugin.getString("pin", ""),
                plugin.getString("token", ""), action, plugin.getString("body", ""));
            if (active.putIfAbsent(id, request) != null) {
                plugin.reject("Duplicate desktop request.");
                return;
            }
            try {
                workers.execute(() -> run(plugin, id, request, action.equals("generate")));
            } catch (RuntimeException stopped) {
                active.remove(id, request);
                request.cancel();
                throw stopped;
            }
        } catch (Exception rejected) {
            plugin.reject("Invalid desktop connection.");
        }
    }

    @PluginMethod public void cancel(PluginCall plugin) {
        Call request = active.get(plugin.getString("id", ""));
        if (request != null) request.cancel();
        plugin.resolve();
    }

    private void run(PluginCall plugin, String id, Call request, boolean stream) {
        try (Response response = request.execute()) {
            JSObject result = new JSObject();
            result.put("status", response.code());
            if (response.code() == 200) {
                if (response.body().contentLength() > PinnedDesktop.LIMIT) throw new IOException();
                InputStream input = response.body().byteStream();
                ByteArrayOutputStream text = new ByteArrayOutputStream();
                byte[] buffer = new byte[8192];
                int n, total = 0;
                while ((n = input.read(buffer)) != -1) {
                    if (request.isCanceled() || (total += n) > PinnedDesktop.LIMIT) throw new IOException();
                    if (stream) {
                        JSObject event = new JSObject();
                        event.put("id", id);
                        event.put("bytes", Base64.encodeToString(buffer, 0, n, Base64.NO_WRAP));
                        notifyListeners("chunk", event);
                    } else text.write(buffer, 0, n);
                }
                if (!stream) result.put("text", text.toString("UTF-8"));
            }
            if (request.isCanceled()) throw new IOException();
            plugin.resolve(result);
        } catch (Exception failure) {
            plugin.reject("Desktop request failed.");
        } finally {
            active.remove(id, request);
        }
    }

    @Override protected void handleOnDestroy() {
        for (Call request : active.values()) request.cancel();
        workers.shutdownNow();
        active.clear();
        super.handleOnDestroy();
    }
}
