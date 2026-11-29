// dev/ci/android-native-ai-smoke.mjs
// Verify a debug WebView can reach the public Kilo gateway through FoliaNative on an emulator.
// This checks native transport only; it does not validate the settings UI or the whole plugin.

// The emulator's WebView devtools endpoint can drop the first connection
// right after `adb forward` on a cold boot (observed: UND_ERR_SOCKET on
// run 46233545379) — retry until a debuggable target is actually listed.
let targets = [];
let lastFailure = '';
for (let attempt = 0; attempt < 15; attempt += 1) {
  try {
    targets = await fetch('http://127.0.0.1:9222/json').then((response) => response.json());
    if (targets.some((item) => (item.type === 'page' || item.type === 'webview') && item.webSocketDebuggerUrl)) break;
    lastFailure = `target types: ${targets.map(item => item.type).join(',')}`;
  } catch (error) {
    lastFailure = String(error);
    targets = [];
  }
  await new Promise((resolve) => setTimeout(resolve, 1000));
}
if (!targets.length) throw new Error(`No CDP targets on 9222 after retries; last failure: ${lastFailure}`);
// Android WebView targets are normally reported as type "page", not "webview".
const target = targets.find((item) => (item.type === 'page' || item.type === 'webview') && item.webSocketDebuggerUrl);
if (!target) throw new Error(`No debuggable Android WebView found; ${lastFailure}`);
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve, { once: true });
  socket.addEventListener('error', reject, { once: true });
});

const expression = `(async () => {
  const plugin = window.Capacitor?.Plugins?.FoliaNative;
  if (!plugin?.httpRequest) throw new Error('FoliaNative bridge unavailable');
  const call = (url, method, bodyText) => plugin.httpRequest({
    url, method, bodyText, bodyBase64: '', redirect: 'follow', timeoutMs: 180000,
    headers: { accept: 'application/json', ...(bodyText ? { 'content-type': 'application/json' } : {}) }
  });
  const decode = value => new TextDecoder().decode(Uint8Array.from(atob(value || ''), c => c.charCodeAt(0)));
  const catalog = await call('https://api.kilo.ai/api/gateway/models', 'GET', '');
  if (catalog.status !== 200) throw new Error('Catalog HTTP ' + catalog.status);
  const data = JSON.parse(decode(catalog.bodyBase64));
  const free = (data.data || []).filter(model => model.isFree === true);
  if (!free.some(model => model.id === 'kilo-auto/free')) throw new Error('Default free model not advertised');
  const body = JSON.stringify({ model: 'kilo-auto/free', stream: false, max_tokens: 2048,
    messages: [{ role: 'user', content: 'Reply with only the word OK.' }] });
  const chat = await call('https://api.kilo.ai/api/gateway/chat/completions', 'POST', body);
  if (chat.status !== 200) throw new Error('Chat HTTP ' + chat.status);
  const result = JSON.parse(decode(chat.bodyBase64));
  const choice = result.choices?.[0];
  if (typeof choice?.message?.content !== 'string' || !choice.message.content.trim()) {
    throw new Error('Model returned no content; finish=' + String(choice?.finish_reason));
  }
  return { catalogStatus: catalog.status, freeModels: free.length, chatStatus: chat.status,
    finishReason: choice.finish_reason, responseNonempty: true };
})()`;

const response = await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('Timed out waiting for native AI smoke test')), 240000);
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data));
    if (message.id !== 1) return;
    clearTimeout(timer);
    resolve(message);
  });
  socket.addEventListener('error', reject, { once: true });
  socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
});
socket.close();
if (response.error || response.result?.exceptionDetails) {
  throw new Error(JSON.stringify(response.error || response.result.exceptionDetails));
}
console.log('Android native AI smoke:', JSON.stringify(response.result?.result?.value));
