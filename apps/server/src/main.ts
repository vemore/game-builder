import { buildApp } from './app';
import { loadServerConfig } from './config';

const config = loadServerConfig();
const { app } = await buildApp({
  config,
  monitorQuota: true,
  packVision: true,
  packCompose: true,
  logger: {
    level: config.logLevel,
    // Never log secrets, even by accident.
    redact: ['req.headers.authorization', 'req.headers.cookie', '*.CLAUDE_CODE_OAUTH_TOKEN'],
  },
});

if (!process.env.CLAUDE_CODE_OAUTH_TOKEN) {
  app.log.warn('CLAUDE_CODE_OAUTH_TOKEN is not set: the AI companion will not be able to answer');
}

const shutdown = async (signal: string) => {
  app.log.info({ signal }, 'shutting down');
  await app.close();
  process.exit(0);
};
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

await app.listen({ port: config.port, host: config.host });
app.log.info(
  { dataDir: config.dataDir, templatesDir: config.templatesDir },
  'game-builder server ready',
);
