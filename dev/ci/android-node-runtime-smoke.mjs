// Separate experimental branch: validate the Node 24 mobile runtime, not the OFM service.
const targets = await fetch('http://127.0.0.1:9222/json').then(r => r.json());
const target = targets.find(item => ['page', 'webview'].includes(item.type) && item.webSocketDebuggerUrl);
if (!target) throw new Error('No WebView target');
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
const expression = `(async () => {
  const plugin = window.Capacitor?.Plugins?.Nodejs;
  if (!plugin?.start) throw new Error('Nodejs plugin not available');
  const result = new Promise(async (resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Node runtime probe timed out')), 90000);
    await plugin.addListener('message', event => {
      if (event.eventName === 'probe-result') { clearTimeout(timer); resolve(event.args?.[0]); }
    });
  });
  await plugin.start();
  for (let n = 0; n < 200; n++) {
    if ((await plugin.isReady()).ready) break;
    await new Promise(resolve => setTimeout(resolve, 200));
    if (n === 199) throw new Error('Node runtime not ready');
  }
  await new Promise(resolve => setTimeout(resolve, 1000));
  await plugin.send({ eventName: 'probe', args: [] });
  const value = await result;
  if (value.error || !value.version?.startsWith('24.') || !value.fileOk || !value.workerOk || !value.httpOk || !value.esmOk) throw new Error('Runtime probe failed: ' + JSON.stringify(value));
  return value;
})()`;
const response = await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('CDP runtime probe timed out')), 120000);
  socket.addEventListener('message', event => { const message = JSON.parse(String(event.data)); if (message.id !== 1) return; clearTimeout(timer); resolve(message); });
  socket.addEventListener('error', reject, { once: true });
  socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
});
socket.close();
if (response.error || response.result?.exceptionDetails) throw new Error(JSON.stringify(response.error || response.result.exceptionDetails));
console.log('Experimental Node runtime smoke:', JSON.stringify(response.result?.result?.value));
