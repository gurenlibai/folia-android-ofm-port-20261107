// dev/ci/android-ofm-embedded-smoke.mjs
// Verify the embedded Our Free Model service inside a debug WebView on an emulator:
// status file, health, authenticated catalog, a real completion, and native SSE.

const targets = await fetch('http://127.0.0.1:9222/json').then((response) => response.json());
const target = targets.find((item) => (item.type === 'page' || item.type === 'webview') && item.webSocketDebuggerUrl);
if (!target) throw new Error(`No debuggable Android WebView found; target types: ${targets.map(item => item.type).join(',')}`);
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve, { once: true });
  socket.addEventListener('error', reject, { once: true });
});

const expression = `(async () => {
  const ofm = window.Capacitor?.Plugins?.FoliaOfm;
  if (!ofm) throw new Error('FoliaOfm bridge unavailable');
  const native = window.Capacitor?.Plugins?.FoliaNative;
  if (!native?.httpRequest) throw new Error('FoliaNative bridge unavailable');

  const wait = ms => new Promise(r => setTimeout(r, ms));
  const tail = async () => { try { return (await ofm.logTail({ lines: 80 })).text || ''; } catch { return ''; } };
  let status = null;
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    status = await ofm.status();
    if (status.failed) throw new Error('embedded service failed: ' + status.error + '\\n--- ofm.log ---\\n' + await tail());
    if (status.running && status.hasKey && status.port > 0) break;
    await wait(1500);
  }
  if (!status?.running) {
    throw new Error('embedded service did not start in 120s\\n--- ofm.log ---\\n' + await tail());
  }

  const probe = await ofm.probe();
  if (probe.healthStatus !== 200) throw new Error('health HTTP ' + probe.healthStatus);
  if (probe.modelCount <= 0) throw new Error('catalog has no models');

  const { key } = await ofm.key();
  if (!key) throw new Error('local API key missing');
  const decode = value => new TextDecoder().decode(Uint8Array.from(atob(value || ''), c => c.charCodeAt(0)));
  const call = (url, method, bodyText, extraHeaders = {}) => native.httpRequest({
    url, method, bodyText, bodyBase64: '', redirect: 'follow', timeoutMs: 180000,
    headers: { accept: 'application/json', ...(bodyText ? { 'content-type': 'application/json' } : {}), ...extraHeaders }
  });

  const catalog = await call(status.url + '/v1/models', 'GET', '', { authorization: 'Bearer ' + key });
  if (catalog.status !== 200) throw new Error('catalog HTTP ' + catalog.status);
  const models = JSON.parse(decode(catalog.bodyBase64)).data || [];
  const pick = models.find(m => String(m.id).includes('kilo')) || models.find(m => String(m.id).startsWith('combo:')) || models[0];
  if (!pick) throw new Error('no usable model in catalog');

  const body = JSON.stringify({ model: pick.id, stream: false, max_tokens: 2048,
    messages: [{ role: 'user', content: 'Reply with only the word OK.' }] });
  const chat = await call(status.url + '/v1/chat/completions', 'POST', body, { authorization: 'Bearer ' + key });
  if (chat.status !== 200) throw new Error('chat HTTP ' + chat.status);
  const result = JSON.parse(decode(chat.bodyBase64));
  const choice = result.choices?.[0];
  const content = typeof choice?.message?.content === 'string' ? choice.message.content : '';
  if (!content.trim()) throw new Error('model returned no content; finish=' + String(choice?.finish_reason));

  // Native SSE: collect lines until the terminal event.
  const stream = await new Promise((resolve, reject) => {
    const lines = [];
    let ended = false;
    const timer = setTimeout(() => reject(new Error('stream timed out')), 180000);
    let chunkHandle = null, endHandle = null;
    const finish = () => {
      if (ended) return;
      ended = true;
      clearTimeout(timer);
      resolve({ count: lines.length, text: lines.join('') });
    };
    ofm.addListener('ofmStreamChunk', event => {
      if (event.requestId !== 'smoke-stream') return;
      lines.push(event.line);
      if (event.line.includes('[DONE]')) finish();
    }).then(h => { chunkHandle = h; });
    ofm.addListener('ofmStreamEnd', event => {
      if (event.requestId !== 'smoke-stream') return;
      finish();
    }).then(h => { endHandle = h; });
    ofm.httpStream({
      url: status.url + '/v1/chat/completions', method: 'POST', requestId: 'smoke-stream',
      headers: { 'content-type': 'application/json', accept: 'text/event-stream', authorization: 'Bearer ' + key },
      bodyText: JSON.stringify({ model: pick.id, stream: true, max_tokens: 2048,
        messages: [{ role: 'user', content: 'Say OK.' }] })
    }).catch(error => { clearTimeout(timer); reject(error); });
  });

  // OpenCode anonymous lane: the catalog must expose the pinned free id, and
  // the upstream answer must be either a real completion or OpenCode's own
  // free-tier quota verdict passed through untouched — never a rejection that
  // would indicate mis-shaped requests. Region/subscription gates stay intact
  // by design; this smoke never works around them.
  const ocModel = models.find(m => m.id === 'deepseek-v4.1-flash-free');
  if (!ocModel) throw new Error('catalog lost the OpenCode free id deepseek-v4.1-flash-free');
  const ocBody = JSON.stringify({ model: ocModel.id, stream: false, max_tokens: 256,
    messages: [{ role: 'user', content: 'Reply with only the word OK.' }] });
  const oc = await call(status.url + '/v1/chat/completions', 'POST', ocBody, { authorization: 'Bearer ' + key });
  let opencodeOutcome = '';
  if (oc.status === 200) {
    const ocResult = JSON.parse(decode(oc.bodyBase64));
    const ocContent = typeof ocResult.choices?.[0]?.message?.content === 'string' ? ocResult.choices[0].message.content : '';
    if (!ocContent.trim()) throw new Error('OpenCode lane returned 200 with no content');
    opencodeOutcome = 'ok';
  } else if (oc.status === 429) {
    const ocError = JSON.parse(decode(oc.bodyBase64)).error || {};
    if (ocError.code !== 'RATE_LIMIT') throw new Error('OpenCode lane unexpected 429: ' + JSON.stringify(ocError));
    opencodeOutcome = 'rate-limited';
  } else {
    throw new Error('OpenCode lane HTTP ' + oc.status + ': ' + decode(oc.bodyBase64).slice(0, 300));
  }

  // Routing chain: the default combo must resolve and dispatch. A live 200
  // proves the chain produced an answer; the chain's own aggregated failure
  // ("exhausted every candidate" after dispatch classified each one) is the
  // other accepted shape — it proves dispatch ran and only upstream quota or
  // availability decided the turn. A 404 (unknown chain), a crash or a
  // mis-shaped body fails the smoke.
  const chainModel = models.find(m => m.id === 'combo:recommended-free');
  if (!chainModel) throw new Error('catalog lost the default routing chain combo:recommended-free');
  const chainBody = JSON.stringify({ model: chainModel.id, stream: false, max_tokens: 256,
    messages: [{ role: 'user', content: 'Reply with only the word OK.' }] });
  const chain = await call(status.url + '/v1/chat/completions', 'POST', chainBody, { authorization: 'Bearer ' + key });
  let routingOutcome = '';
  if (chain.status === 200) {
    const chainResult = JSON.parse(decode(chain.bodyBase64));
    const chainContent = typeof chainResult.choices?.[0]?.message?.content === 'string' ? chainResult.choices[0].message.content : '';
    if (!chainContent.trim()) throw new Error('routing chain returned 200 with no content');
    routingOutcome = 'ok';
  } else if (chain.status === 502) {
    const chainMessage = String((JSON.parse(decode(chain.bodyBase64)).error || {}).message || '');
    if (!chainMessage.includes('exhausted every candidate')) {
      throw new Error('routing chain HTTP 502 without chain-exhaustion detail: ' + chainMessage.slice(0, 300));
    }
    routingOutcome = 'chain-exhausted';
  } else {
    throw new Error('routing chain HTTP ' + chain.status + ': ' + decode(chain.bodyBase64).slice(0, 300));
  }

  // Gateway auth fence: both protocol surfaces must refuse unauthenticated
  // callers before touching any upstream.
  const fenceModels = await call(status.url + '/v1/models', 'GET', '');
  if (fenceModels.status !== 401) throw new Error('unauthenticated /v1/models answered HTTP ' + fenceModels.status + ' instead of 401');
  const fenceBody = JSON.stringify({ model: pick.id, max_tokens: 64,
    messages: [{ role: 'user', content: 'Reply with only the word OK.' }] });
  const fenceMessages = await call(status.url + '/v1/messages', 'POST', fenceBody);
  if (fenceMessages.status !== 401) throw new Error('unauthenticated /v1/messages answered HTTP ' + fenceMessages.status + ' instead of 401');

  // Anthropic Messages adapter live on device: x-api-key auth in, an
  // Anthropic-shaped message out (id, type, content blocks, stop_reason).
  const anthropic = await call(status.url + '/v1/messages', 'POST', fenceBody, { 'x-api-key': key });
  if (anthropic.status !== 200) throw new Error('anthropic adapter HTTP ' + anthropic.status + ': ' + decode(anthropic.bodyBase64).slice(0, 300));
  const message = JSON.parse(decode(anthropic.bodyBase64));
  if (message.type !== 'message' || !Array.isArray(message.content) || !message.content.length) {
    throw new Error('anthropic adapter returned a non-Anthropic body: ' + decode(anthropic.bodyBase64).slice(0, 300));
  }
  const messageText = message.content.filter(block => block.type === 'text').map(block => block.text || '').join('');
  if (!messageText.trim()) throw new Error('anthropic adapter returned no text content');
  if (!message.stop_reason) throw new Error('anthropic adapter response missing stop_reason');

  // Capability flags gate the shipped rows: the installed APK must mount the
  // account-channel pack and the server-authorized EAC surface (never a
  // bypass — the gate itself is what we assert).
  const health = await call(status.url + '/health', 'GET', '');
  if (health.status !== 200) throw new Error('health during gateway checks HTTP ' + health.status);
  const caps = JSON.parse(decode(health.bodyBase64)).capabilities || {};
  if (caps.accountChannels !== true) throw new Error('capabilities.accountChannels must be true, got ' + JSON.stringify(caps));
  if (caps.eac !== true) throw new Error('capabilities.eac must be true, got ' + JSON.stringify(caps));

  // Cancellation: start a long native stream, cancel on the first chunk and
  // require the terminal event to report cancelled, then re-probe health so a
  // cancel that took the service down cannot pass.
  const cancel = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('cancel test timed out')), 120000);
    let sawChunk = false;
    const finish = value => { clearTimeout(timer); resolve(value); };
    const fail = error => { clearTimeout(timer); reject(error); };
    (async () => {
      await ofm.addListener('ofmStreamChunk', event => {
        if (event.requestId !== 'smoke-cancel' || sawChunk) return;
        sawChunk = true;
        ofm.cancelStream({ requestId: 'smoke-cancel' }).catch(() => {});
      });
      await ofm.addListener('ofmStreamEnd', event => {
        if (event.requestId !== 'smoke-cancel') return;
        finish({ cancelled: event.cancelled, status: event.status, sawChunk });
      });
      await ofm.httpStream({
        url: status.url + '/v1/chat/completions', method: 'POST', requestId: 'smoke-cancel',
        headers: { 'content-type': 'application/json', accept: 'text/event-stream', authorization: 'Bearer ' + key },
        bodyText: JSON.stringify({ model: pick.id, stream: true, max_tokens: 4096,
          messages: [{ role: 'user', content: 'Count from 1 to 300, one number per line. Do not stop before 300.' }] })
      });
    })().catch(fail);
  });
  if (!cancel.sawChunk) throw new Error('cancel test saw no chunks before the stream ended');
  if (!cancel.cancelled) throw new Error('cancel test ended without cancelled=true (status ' + cancel.status + ')');
  const afterCancel = await ofm.probe();
  if (afterCancel.healthStatus !== 200) throw new Error('health after cancel HTTP ' + afterCancel.healthStatus);

  return {
    version: status.version, port: status.port, healthStatus: probe.healthStatus,
    modelCount: probe.modelCount, model: pick.id, chatStatus: chat.status,
    finishReason: choice?.finish_reason, responseNonempty: true,
    streamLines: stream.count, streamHadData: stream.text.includes('data:'),
    opencodeOutcome, routingOutcome, anthropicOutcome: 'ok', authFence: '401/401',
    capabilitiesVerified: 'accountChannels+eac',
    cancelVerified: cancel.cancelled
  };
})()`;

const response = await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('Timed out waiting for embedded OFM smoke test')), 300000);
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
console.log('Android embedded OFM smoke:', JSON.stringify(response.result?.result?.value));
