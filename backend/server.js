require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { info: logInfo, error: logError } = require('./utils/logger');

const logRoutes = require('./routes/logs');
const incidentRoutes = require('./routes/incidents');
const analyzeRoutes = require('./routes/analyze');
const healthRoutes = require('./routes/health');
const streamRoutes = require('./routes/stream');
const errorHandler = require('./middleware/errorHandler');
const requestIdMiddleware = require('./middleware/requestId');
const requestLogger = require('./middleware/requestLogger');
const { bootstrapData } = require('./services/bootstrapService');
const { validateDependencies } = require('./services/dependencyHealth');

const app = express();
const PORT = process.env.PORT || 3001;
const HOST = process.env.HOST || '0.0.0.0';

const timingMiddleware = require('./middleware/timing');

app.use(cors());
app.use(express.json({ limit: process.env.REQUEST_SIZE_LIMIT || '2mb' }));
app.use(requestIdMiddleware);
app.use(timingMiddleware);
app.use(requestLogger);

app.use('/api/logs', logRoutes);
app.use('/api/incidents', incidentRoutes);
app.use('/api/analyze', analyzeRoutes);
app.use('/api/health', healthRoutes);
app.use('/api/stream', streamRoutes);

app.use(errorHandler);

async function startServer() {
  try {
    // Step 1: Validate dependencies BEFORE bootstrap
    logInfo('Validating dependencies');
    const deps = await validateDependencies();
    if (!deps.ready) {
      const message = `Missing dependencies: ${deps.errors.join('; ')}`;
      logError(message, { phase: 'startup' });
      throw new Error(message);
    }
    logInfo('All dependencies validated', { models: deps.ollama.models });

    // Step 2: Bootstrap data
    await bootstrapData();
    logInfo('Data initialization complete');

    // Step 3: Start server
    return new Promise((resolve, reject) => {
      const server = app.listen(PORT, HOST, () => {
        logInfo('Server started', { host: HOST, port: PORT });
        resolve(server);
      });

      // Graceful shutdown handling
      const shutdown = async (signal) => {
        logInfo(`Received ${signal}, shutting down gracefully`);

        server.close(async () => {
          logInfo('HTTP server closed');

          // Clear embedding cache
          const { clearEmbeddingCache } = require('./services/embeddingService');
          if (typeof clearEmbeddingCache === 'function') {
            clearEmbeddingCache();
            logInfo('Embedding cache cleared');
          }

          logInfo('Shutdown complete');
          process.exit(0);
        });

        // Force exit after 30 seconds
        setTimeout(() => {
          logError('Force shutdown after timeout');
          process.exit(1);
        }, 30000);
      };

      process.on('SIGTERM', () => shutdown('SIGTERM'));
      process.on('SIGINT', () => shutdown('SIGINT'));

      server.on('error', (err) => {
        if (err.code === 'EADDRINUSE') {
          logError(`Port ${PORT} is already in use`, { code: err.code });
          reject(new Error(`Port ${PORT} is already in use. Please stop the existing process or set PORT env variable.`));
        } else {
          logError('Server error', { error: err.message, code: err.code });
          reject(err);
        }
      });
    });
  } catch (error) {
    logError('Failed to start server', { error: error.message });
    throw error;
  }
}

if (require.main === module) {
  process.on('unhandledRejection', (reason, promise) => {
    logError('Unhandled Rejection', { reason: String(reason) });
  });

  process.on('uncaughtException', (error) => {
    logError('Uncaught Exception', { error: error.message, stack: error.stack });
    setTimeout(() => process.exit(1), 1000);
  });

  startServer()
    .then(() => {
      logInfo('Server ready');
    })
    .catch((error) => {
      logError('Failed to start server', { error: error.message });
      process.exit(1);
    });
}

module.exports = {
  app,
  startServer,
};
