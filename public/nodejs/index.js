// Runtime compatibility probe only. This does not run the Our Free Model service.
const { app, channel } = require('bridge');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { Worker } = require('node:worker_threads');
channel.on('probe', async () => {
  let server;
  try {
    const file = path.join(app.datadir(), 'folia-runtime-probe.txt');
    fs.writeFileSync(file, 'ok');
    const fileOk = fs.readFileSync(file, 'utf8') === 'ok';
    fs.unlinkSync(file);
    const workerResult = await new Promise((resolve, reject) => {
      const worker = new Worker("require('node:worker_threads').parentPort.postMessage('ok')", { eval: true });
      worker.once('message', resolve); worker.once('error', reject);
    });
    server = http.createServer((req, res) => res.end('ok'));
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    const httpOk = await fetch(`http://127.0.0.1:${server.address().port}`).then(response => response.text()) === 'ok';
    const esmOk = (await import('node:crypto')).randomUUID().length === 36;
    channel.post('probe-result', { version: process.versions.node, fileOk, workerOk: workerResult === 'ok', httpOk, esmOk });
  } catch (error) { channel.post('probe-result', { error: String(error) }); }
  finally { server?.close(); }
});
