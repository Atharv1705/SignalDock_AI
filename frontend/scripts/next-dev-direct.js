#!/usr/bin/env node

const { startServer } = require('next/dist/server/lib/start-server');

const port = Number.parseInt(process.env.PORT || '3000', 10);
const hostname = process.env.HOSTNAME || undefined;

process.env.NODE_ENV ||= 'development';
process.env.NEXT_RUNTIME ||= 'nodejs';
process.env.__NEXT_DEV_SERVER ||= '1';
process.env.NEXT_PRIVATE_WORKER ||= '1';
process.env.NEXT_PRIVATE_START_TIME ||= Date.now().toString();

startServer({
  dir: process.cwd(),
  port,
  hostname,
  allowRetry: !process.env.PORT,
  isDev: true,
}).catch((error) => {
  console.error(error);
  process.exit(1);
});
