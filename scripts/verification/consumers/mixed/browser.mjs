/** Serves a built app to Chromium and records what each page transferred and drew. */
import { createServer } from 'node:http';
import { gzipSync } from 'node:zlib';

const TYPES = { js: 'text/javascript', css: 'text/css', html: 'text/html' };

/**
 * Serves one build on its own loopback port with a CDN's headers: hashed assets are gzipped and
 * cacheable, pages are not. `/article` frames every document in `documents`.
 *
 * @param documents - Saved documents by the name a page's query string asks for.
 * @param options.missing - An asset to answer with 404, as after a bad deploy.
 */
export async function serveApp({ chunks, assets }, documents, { missing } = {}) {
  const transfers = [];
  const bodies = new Map();
  for (const [file, { code }] of chunks) bodies.set(file, gzipSync(code, { level: 9 }));
  for (const [file, source] of assets) if (/^assets\/.+\.(?:js|css)$/.test(file)) bodies.set(file, gzipSync(source, { level: 9 }));

  const page = (file, name) => {
    const saved = JSON.stringify(documents[name]).replaceAll('<', '\\u003c');
    return assets.get(file).replace(/(<script type="application\/json" id="document">)/, (tag) => tag + saved);
  };
  const article = (file) =>
    `<!doctype html>${Object.keys(documents).map((name) => `<iframe name="${name}" src="${file(name)}" width="640" height="500"></iframe>`).join('')}`;

  const server = createServer((request, response) => {
    const { pathname, searchParams } = new URL(request.url, 'http://consumer.test');
    const file = pathname.slice(1);
    if (file === 'favicon.ico') return response.writeHead(204).end();
    if (file === 'article') {
      const frame = (name) => (assets.has('lazy.html') ? `/lazy.html?document=${name}` : `/${name}-page.html?document=${name}`);
      return response.writeHead(200, { 'content-type': TYPES.html }).end(article(frame));
    }
    if (assets.has(file) && file.endsWith('.html')) {
      return response.writeHead(200, { 'content-type': TYPES.html }).end(page(file, searchParams.get('document')));
    }
    const body = file === missing ? undefined : bodies.get(file);
    transfers.push({ file, status: body ? 200 : 404, bytes: body?.length ?? 0 });
    if (!body) return response.writeHead(404).end();
    return response
      .writeHead(200, {
        'content-type': TYPES[file.split('.').pop()],
        'content-encoding': 'gzip',
        'cache-control': 'public, max-age=31536000, immutable',
      })
      .end(body);
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    /** The scripts sent since the last call, in order, repeats included. */
    takeScripts: () => transfers.splice(0).filter(({ file }) => file.endsWith('.js')),
    close: () => new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    }),
  };
}

/**
 * Waits for a page or frame to finish with its document and returns what happened. One that never
 * finishes comes back as `stuck` with the error it threw, so the other pages still get checked.
 */
export async function settle(frame) {
  try {
    await frame.waitForFunction(() => window.outcome && window.outcome.state !== 'loading');
  } catch (error) {
    if (error.name !== 'TimeoutError') throw error;
    const thrown = await (frame.page?.() ?? frame).pageErrors();
    return { state: 'stuck', errors: [], cause: thrown.map(String).join('; ') || error.message, steps: [] };
  }
  return frame.evaluate(() => {
    const { state, errors, cause, steps } = window.outcome;
    return {
      state,
      errors,
      cause,
      steps,
      fallback: document.querySelector('#fallback') !== null,
      markup: document.querySelector('#stage').outerHTML,
      // The app's stylesheet is its only linked one. A 404 leaves it with no rules.
      styled: [...document.styleSheets].some(({ href, cssRules }) => href && cssRules.length > 0),
    };
  });
}

/**
 * Lists the ways a page that should have drawn didn't. A visible fallback counts as a failure
 * even though the reader still sees something.
 */
export function drawingProblems(label, { state, cause, errors, fallback, markup, styled }) {
  if (state !== 'drawn') return [`${label} ended ${state}: ${cause ?? JSON.stringify(errors)}`];
  const problems = [];
  if (fallback) problems.push(`${label} drew but still shows its fallback`);
  if (!/<svg|<table/.test(markup)) problems.push(`${label} reported a drawing but the stage is empty`);
  if (!styled) problems.push(`${label} drew without its stylesheet`);
  return problems;
}

/** Lists the differences between the scripts a page transferred and the files its graph names. */
export function transferProblems(label, scripts, chunks, expected) {
  const problems = scripts.filter(({ status }) => status !== 200).map(({ file }) => `${label} got 404 for ${file}`);
  const files = scripts.map(({ file }) => file);
  for (const file of new Set(files)) {
    const times = files.filter((other) => other === file).length;
    if (times > 1) problems.push(`${label} transferred ${file} ${times} times`);
    if (!expected.has(file)) problems.push(`${label} transferred ${file}, which its graph doesn't name`);
  }
  for (const file of expected) if (!files.includes(file)) problems.push(`${label} never requested ${file}`);
  const sent = scripts.reduce((total, { bytes }) => total + bytes, 0);
  const named = [...expected].reduce((total, file) => total + gzipSync(chunks.get(file).code, { level: 9 }).length, 0);
  if (problems.length === 0 && sent !== named) problems.push(`${label} transferred ${sent} bytes, its graph has ${named}`);
  return problems;
}
