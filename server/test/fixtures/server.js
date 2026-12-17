import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Creates a lightweight test HTTP fixture server.
 */
export function createFixtureServer() {
  const hits = new Map();
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const port = req.socket.localPort;
    hits.set(url.pathname, (hits.get(url.pathname) ?? 0) + 1);

    if (url.pathname === '/redirect-chain') {
      res.writeHead(302, { Location: '/redirect-private' });
      res.end();
      return;
    }

    if (url.pathname === '/redirect-ok') {
      res.writeHead(301, { Location: '/simple.html' });
      res.end();
      return;
    }

    if (url.pathname === '/private-subresource') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<img src="http://localhost:${port}/secret" alt="">`);
      return;
    }

    if (url.pathname === '/redirect-private') {
      res.writeHead(302, { Location: `http://localhost:${port}/secret` });
      res.end();
      return;
    }

    if (url.pathname === '/redirect-loopback-ipv6') {
      res.writeHead(302, { Location: `http://[::1]:${port}/secret` });
      res.end();
      return;
    }

    if (url.pathname === '/secret') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<h1>Secret Private Page</h1>');
      return;
    }

    if (url.pathname === '/slow') {
      // Intentionally delay past test timeout
      setTimeout(() => {
        if (!res.writableEnded) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end('<h1>Slow Response</h1>');
        }
      }, 5000);
      return;
    }

    if (url.pathname === '/' || url.pathname === '/simple.html') {
      const filePath = path.join(__dirname, 'simple.html');
      const content = fs.readFileSync(filePath, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(content);
      return;
    }

    if (url.pathname === '/clean-a11y.html') {
      const filePath = path.join(__dirname, 'clean-a11y.html');
      const content = fs.readFileSync(filePath, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(content);
      return;
    }

    if (url.pathname === '/a11y-violations.html') {
      const filePath = path.join(__dirname, 'a11y-violations.html');
      const content = fs.readFileSync(filePath, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(content);
      return;
    }

    if (url.pathname === '/clean-errors.html') {
      const filePath = path.join(__dirname, 'clean-errors.html');
      const content = fs.readFileSync(filePath, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(content);
      return;
    }

    if (url.pathname === '/errors-page.html') {
      const filePath = path.join(__dirname, 'errors-page.html');
      const content = fs.readFileSync(filePath, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(content);
      return;
    }

    if (url.pathname === '/clean-typography.html') {
      const filePath = path.join(__dirname, 'clean-typography.html');
      const content = fs.readFileSync(filePath, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(content);
      return;
    }

    if (url.pathname === '/bad-typography.html') {
      const filePath = path.join(__dirname, 'bad-typography.html');
      const content = fs.readFileSync(filePath, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(content);
      return;
    }

    if (url.pathname === '/template.html') {
      const filePath = path.join(__dirname, 'template.html');
      const content = fs.readFileSync(filePath, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(content);
      return;
    }

    if (url.pathname === '/plain.html') {
      const filePath = path.join(__dirname, 'plain.html');
      const content = fs.readFileSync(filePath, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(content);
      return;
    }

    if (url.pathname === '/nav-home.html') {
      const filePath = path.join(__dirname, 'nav-home.html');
      const content = fs.readFileSync(filePath, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(content);
      return;
    }

    if (url.pathname === '/nav-level1.html') {
      const filePath = path.join(__dirname, 'nav-level1.html');
      const content = fs.readFileSync(filePath, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(content);
      return;
    }

    if (url.pathname === '/nav-target-depth2.html') {
      const filePath = path.join(__dirname, 'nav-target-depth2.html');
      const content = fs.readFileSync(filePath, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(content);
      return;
    }

    if (url.pathname === '/nav-orphan.html') {
      const filePath = path.join(__dirname, 'nav-orphan.html');
      const content = fs.readFileSync(filePath, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(content);
      return;
    }

    const fixtureFile = path.join(__dirname, path.basename(url.pathname));
    if (url.pathname.endsWith('.html') && fs.existsSync(fixtureFile)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(fs.readFileSync(fixtureFile, 'utf8'));
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not Found');
  });

  return {
    hits: (pathname) => hits.get(pathname) ?? 0,
    /**
     * Starts listening on an ephemeral port on 127.0.0.1.
     * @returns {Promise<{ port: number, baseUrl: string, url: string }>}
     */
    start() {
      return new Promise((resolve, reject) => {
        server.on('error', reject);
        server.listen(0, '127.0.0.1', () => {
          const address = server.address();
          const port = address.port;
          resolve({
            port,
            baseUrl: `http://127.0.0.1:${port}`,
            url: `http://127.0.0.1:${port}/simple.html`,
          });
        });
      });
    },
    /**
     * Stops the HTTP fixture server and closes active connections.
     * @returns {Promise<void>}
     */
    stop() {
      return new Promise((resolve) => {
        if (typeof server.closeAllConnections === 'function') {
          server.closeAllConnections();
        }
        server.close(() => resolve());
      });
    },
  };
}
