import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createApiApp } from './server/createApp.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const { app } = createApiApp(undefined, {
    allowAnyLogin: !isProduction && process.env.ALLOW_ANY_LOGIN !== 'false',
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    const distIndex = path.join(distPath, 'index.html');
    if (!fs.existsSync(distIndex)) {
      console.log('dist/index.html not found; building production client bundle...');
      const { build } = await import('vite');
      await build();
    }
    if (fs.existsSync(distIndex)) {
      app.use(express.static(distPath));
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api/')) {
          next();
          return;
        }
        res.sendFile(distIndex);
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`STARK 2K89 server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
