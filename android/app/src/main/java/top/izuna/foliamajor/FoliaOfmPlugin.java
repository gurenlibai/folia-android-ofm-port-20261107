package top.izuna.foliamajor;

import android.content.Intent;
import android.webkit.CookieManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.io.File;
import java.io.IOException;
import java.util.Iterator;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import okhttp3.Call;
import okhttp3.Headers;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;
import okhttp3.ResponseBody;
import okio.BufferedSource;

/**
 * Android half of the embedded Our Free Model service.
 *
 * The Node runtime owns every credential: this plugin only reads the generated
 * local API key out of the app-private settings file, redeems the one-time
 * console link into the WebView cookie jar, and provides a cancellable SSE
 * bridge so the WebView can consume streaming answers without buffering the
 * whole body (Capacitor's httpRequest cannot).
 */
@CapacitorPlugin(name = "FoliaOfm")
public class FoliaOfmPlugin extends Plugin {

    private static final String DATA_DIR = "ofm";
    private static final String SETTINGS_FILE = "settings.json";
    private static final String STATUS_FILE = "ofm-status.json";
    private static final String LOG_FILE = "ofm.log";

    private final OkHttpClient client = new OkHttpClient.Builder()
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(0, TimeUnit.MILLISECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .build();

    private final AtomicInteger streamIds = new AtomicInteger(0);
    private final Map<String, Call> streams = new ConcurrentHashMap<>();
    /**
     * Terminal-once guard: every stream emits exactly one ofmStreamEnd.
     * Without it, OkHttp's onFailure (fired by cancel()) can race
     * cancelStream's own end event and deliver cancelled=false first —
     * observed as a flaky emulator-smoke cancel check (run 46234791344).
     */
    private final Set<String> endedStreams = ConcurrentHashMap.newKeySet();

    private File dataDir() {
        return new File(getContext().getFilesDir(), DATA_DIR);
    }

    private String readText(File file) throws IOException {
        StringBuilder text = new StringBuilder();
        try (java.io.BufferedReader reader = new java.io.BufferedReader(
                new java.io.InputStreamReader(new java.io.FileInputStream(file), java.nio.charset.StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) text.append(line).append('\n');
        }
        return text.toString();
    }

    private JSONObject readJson(File file) {
        try {
            if (!file.isFile()) return null;
            return new JSONObject(readText(file));
        } catch (Exception error) {
            return null;
        }
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject result = new JSObject();
        JSONObject status = readJson(new File(dataDir(), STATUS_FILE));
        JSONObject settings = readJson(new File(dataDir(), SETTINGS_FILE));
        boolean failed = status != null && status.optBoolean("failed", false);
        result.put("running", status != null && !failed);
        result.put("failed", failed);
        result.put("error", status == null ? "" : status.optString("error", ""));
        result.put("port", status == null ? 0 : status.optInt("port", 0));
        result.put("version", status == null ? "" : status.optString("version", ""));
        result.put("product", status == null ? "" : status.optString("product", ""));
        result.put("startedAt", status == null ? "" : status.optString("startedAt", ""));
        result.put("consoleUrl", status == null ? "" : status.optString("managementUrl", ""));
        result.put("url", status == null ? "" : status.optString("url", ""));
        result.put("hasKey", settings != null && !settings.optString("forwardKey", "").isEmpty());
        result.put("dataDir", dataDir().getAbsolutePath());
        call.resolve(result);
    }

    /** The key never leaves the app sandbox except into this WebView's memory. */
    @PluginMethod
    public void key(PluginCall call) {
        JSONObject settings = readJson(new File(dataDir(), SETTINGS_FILE));
        String key = settings == null ? "" : settings.optString("forwardKey", "");
        JSObject result = new JSObject();
        result.put("key", key);
        call.resolve(result);
    }

    @PluginMethod
    public void logTail(PluginCall call) {
        int lines = Math.max(1, Math.min(call.getInt("lines", 120), 400));
        StringBuilder output = new StringBuilder();
        try {
            File file = new File(dataDir(), LOG_FILE);
            if (file.isFile()) {
                java.util.List<String> all = new java.util.ArrayList<>();
                try (java.io.BufferedReader reader = new java.io.BufferedReader(
                        new java.io.InputStreamReader(new java.io.FileInputStream(file), java.nio.charset.StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = reader.readLine()) != null) all.add(line);
                }
                int start = Math.max(0, all.size() - lines);
                for (int index = start; index < all.size(); index += 1) output.append(all.get(index)).append('\n');
            }
        } catch (Exception ignored) {
            output.append("log unavailable\n");
        }
        JSObject result = new JSObject();
        result.put("text", output.toString());
        call.resolve(result);
    }

    /**
     * Redeem the one-time console link inside the app so the cookie exists
     * before the user opens the console, even if they open it much later.
     */
    @PluginMethod
    public void prepareConsole(PluginCall call) {
        String managementUrl = call.getString("managementUrl", "");
        String baseUrl = call.getString("baseUrl", "");
        if (managementUrl == null || managementUrl.isEmpty()) {
            call.reject("Missing managementUrl");
            return;
        }
        // The console link carries its one-time login token in the URL
        // fragment (#login=...). Fragments are client-side only: OkHttp would
        // strip it, so a plain GET could never redeem the link (this left the
        // management surface answering 401 "请先登录管理页面" forever). Exchange
        // the token for the HttpOnly session cookie exactly like the console
        // page does — POST /api/management/session {bootstrapToken} — and
        // store the Set-Cookie in the native CookieManager.
        int hash = managementUrl.indexOf('#');
        String fragment = hash >= 0 ? managementUrl.substring(hash + 1) : "";
        String token = fragment.startsWith("login=") ? fragment.substring("login=".length()) : "";
        String cleanUrl = hash >= 0 ? managementUrl.substring(0, hash) : managementUrl;
        if (token.isEmpty()) {
            call.reject("Console link has no #login fragment");
            return;
        }
        String sessionUrl = (cleanUrl.endsWith("/") ? cleanUrl.substring(0, cleanUrl.length() - 1) : cleanUrl)
                + "/api/management/session";
        JSONObject payload = new JSONObject();
        try {
            payload.put("bootstrapToken", token);
        } catch (Exception error) {
            call.reject("Console token could not be encoded: " + error.getMessage());
            return;
        }
        Request request = new Request.Builder()
                .url(sessionUrl)
                .post(RequestBody.create(MediaType.parse("application/json"), payload.toString()))
                .build();
        client.newCall(request).enqueue(new okhttp3.Callback() {
            @Override
            public void onFailure(Call call1, IOException error) {
                call.reject("Console login link failed: " + error.getClass().getSimpleName());
            }

            @Override
            public void onResponse(Call call1, Response response) {
                try (Response ignored = response) {
                    storeCookies(sessionUrl, response.headers());
                    if (baseUrl != null && !baseUrl.isEmpty()) {
                        String existing = CookieManager.getInstance().getCookie(baseUrl);
                        if (existing == null || existing.isEmpty()) {
                            // Redirect responses may set cookies against the origin above.
                            storeCookies(baseUrl, response.headers());
                        }
                    }
                    JSObject result = new JSObject();
                    result.put("ok", response.isSuccessful());
                    result.put("status", response.code());
                    call.resolve(result);
                } catch (Exception error) {
                    call.reject("Console login failed: " + error.getClass().getSimpleName());
                }
            }
        });
    }

    private void storeCookies(String url, Headers headers) {
        CookieManager manager = CookieManager.getInstance();
        manager.setAcceptCookie(true);
        for (int index = 0; index < headers.size(); index += 1) {
            if (!"Set-Cookie".equalsIgnoreCase(headers.name(index))) continue;
            manager.setCookie(url, headers.value(index));
        }
        manager.flush();
    }

    @PluginMethod
    public void openConsole(PluginCall call) {
        String baseUrl = call.getString("baseUrl", "http://127.0.0.1:18900/");
        Intent intent = new Intent(getContext(), OfmConsoleActivity.class);
        intent.putExtra(OfmConsoleActivity.EXTRA_URL, baseUrl);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    /** Health probe plus authenticated model count, without exposing the key. */
    @PluginMethod
    public void probe(PluginCall call) {
        JSONObject settings = readJson(new File(dataDir(), SETTINGS_FILE));
        JSONObject status = readJson(new File(dataDir(), STATUS_FILE));
        if (status == null) {
            call.reject("Local service is not running");
            return;
        }
        String baseUrl = status.optString("url", "");
        String key = settings == null ? "" : settings.optString("forwardKey", "");
        if (baseUrl.isEmpty() || key.isEmpty()) {
            call.reject("Local service is not ready");
            return;
        }
        new Thread(() -> {
            try {
                Request healthRequest = new Request.Builder().url(baseUrl + "/health").get().build();
                int healthStatus;
                try (Response health = client.newCall(healthRequest).execute()) {
                    healthStatus = health.code();
                }
                Request modelsRequest = new Request.Builder()
                        .url(baseUrl + "/v1/models")
                        .header("Authorization", "Bearer " + key)
                        .get()
                        .build();
                int modelCount;
                try (Response models = client.newCall(modelsRequest).execute()) {
                    modelCount = -1;
                    ResponseBody body = models.body();
                    if (body != null) {
                        JSONObject payload = new JSONObject(body.string());
                        if (payload.optJSONArray("data") != null) modelCount = payload.getJSONArray("data").length();
                    }
                }
                JSObject result = new JSObject();
                result.put("healthStatus", healthStatus);
                result.put("modelCount", modelCount);
                call.resolve(result);
            } catch (Exception error) {
                call.reject("Probe failed: " + error.getClass().getSimpleName());
            }
        }).start();
    }

    /**
     * Stream an SSE response line by line. Callers receive `ofmStreamChunk`
     * events and one terminal `ofmStreamEnd` (status, cancelled or error).
     */
    @PluginMethod
    public void httpStream(PluginCall call) {
        String url = call.getString("url", "");
        String method = call.getString("method", "POST");
        String bodyText = call.getString("bodyText", "");
        String requestId = call.getString("requestId", "");
        if (url == null || url.isEmpty()) {
            call.reject("Missing request url");
            return;
        }
        String id = requestId == null || requestId.isEmpty()
                ? "stream-" + streamIds.incrementAndGet()
                : requestId;

        Request.Builder builder = new Request.Builder().url(url);
        JSObject headers = call.getObject("headers");
        if (headers != null) {
            Iterator<String> names = headers.keys();
            while (names.hasNext()) {
                String name = names.next();
                Object value = headers.opt(name);
                if (value != null) builder.header(name, String.valueOf(value));
            }
        }
        RequestBody body = (bodyText == null || bodyText.isEmpty())
                ? null
                : RequestBody.create(MediaType.parse("application/json"), bodyText);
        String verb = method == null ? "POST" : method;
        if (body == null) builder.method(verb, null); else builder.method(verb, body);

        Request request = builder.build();
        Call httpCall = client.newCall(request);
        streams.put(id, httpCall);
        JSObject accepted = new JSObject();
        accepted.put("requestId", id);
        call.resolve(accepted);

        httpCall.enqueue(new okhttp3.Callback() {
            @Override
            public void onFailure(Call failed, IOException error) {
                streams.remove(id);
                emitEnd(id, -1, false, error.getClass().getSimpleName());
            }

            @Override
            public void onResponse(Call completed, Response response) {
                try (Response ignored = response) {
                    ResponseBody body = response.body();
                    if (body == null) {
                        emitEnd(id, response.code(), false, "empty body");
                        return;
                    }
                    BufferedSource source = body.source();
                    String line;
                    while ((line = source.readUtf8Line()) != null) {
                        JSObject chunk = new JSObject();
                        chunk.put("requestId", id);
                        chunk.put("line", line);
                        notifyListeners("ofmStreamChunk", chunk);
                    }
                    emitEnd(id, response.code(), false, "");
                } catch (Exception error) {
                    emitEnd(id, -1, false, error.getClass().getSimpleName());
                } finally {
                    streams.remove(id);
                }
            }
        });
    }

    private void emitEnd(String id, int status, boolean cancelled, String error) {
        // First terminal event wins; later duplicates (cancel vs onFailure)
        // are dropped. The size cap is only a leak guard for ids that never
        // reach a racing emitter.
        if (endedStreams.size() >= 512) endedStreams.clear();
        if (!endedStreams.add(id)) return;
        JSObject end = new JSObject();
        end.put("requestId", id);
        end.put("status", status);
        end.put("cancelled", cancelled);
        end.put("error", error == null ? "" : error);
        notifyListeners("ofmStreamEnd", end);
    }

    @PluginMethod
    public void cancelStream(PluginCall call) {
        String id = call.getString("requestId", "");
        // Claim the terminal event BEFORE cancelling: cancel() can trigger
        // onFailure synchronously enough to emit cancelled=false first.
        emitEnd(id == null ? "" : id, -1, true, "");
        Call running = id == null ? null : streams.remove(id);
        if (running != null) running.cancel();
        call.resolve();
    }
}
