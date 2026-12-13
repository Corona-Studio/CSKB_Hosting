import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MIME_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function copyDirectoryMissing(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirectoryMissing(srcPath, destPath);
    } else if (entry.isFile() && !fs.existsSync(destPath)) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

/**
 * Serves `docs/public/` during `astro dev` and copies it into `dist/` after `astro build`,
 * keeping all documentation images and fonts inside the `docs` submodule without duplication.
 */
export default function docsPublicIntegration() {
  const docsPublicDir = path.resolve(process.cwd(), 'docs/public');
  const hostPublicDir = path.resolve(process.cwd(), 'public');

  return {
    name: 'cskb-docs-public',
    hooks: {
      'astro:server:setup': ({ server }) => {
        server.middlewares.use((req, res, next) => {
          if (!req.url || (req.method !== 'GET' && req.method !== 'HEAD')) {
            next();
            return;
          }
          const cleanUrl = decodeURIComponent(req.url.split('?')[0].split('#')[0]);
          const relative = cleanUrl.replace(/^\/+/, '');
          if (!relative) {
            next();
            return;
          }
          const hostCandidate = path.resolve(hostPublicDir, relative);
          if (
            hostCandidate.startsWith(hostPublicDir + path.sep) &&
            fs.existsSync(hostCandidate) &&
            fs.statSync(hostCandidate).isFile()
          ) {
            next();
            return;
          }
          const candidate = path.resolve(docsPublicDir, relative);
          if (!candidate.startsWith(docsPublicDir + path.sep)) {
            next();
            return;
          }
          if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
            const ext = path.extname(candidate).toLowerCase();
            res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
            fs.createReadStream(candidate).pipe(res);
            return;
          }
          next();
        });
      },
      'astro:build:done': ({ dir }) => {
        const outDir = fileURLToPath(dir);
        copyDirectoryMissing(docsPublicDir, outDir);
      },
    },
  };
}
