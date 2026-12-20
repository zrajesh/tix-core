require('dotenv').config();
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const morgan = require('morgan');
const { config } = require('./config');
const logger = require('./config/logger');
const { RedisClient } = require('./config/redis');
const errorHandler = require('./middlewares/error.middleware');
const { notFound } = require('./middlewares/notFound.middleware');
const { reqLogger } = require('./middlewares/req.middleware');
const { corsMiddleware } = require('./middlewares/cors.middleware');
const routes = require('./routes');

const app = express();

app.set('trust proxy', 1);

app.use(corsMiddleware);
app.use(helmet({
     crossOriginOpenerPolicy: false,
     crossOriginEmbedderPolicy: false,
}));
app.use(reqLogger);

// Skip JSON parsing for Razorpay webhook — signature verification needs raw bytes
app.use((req, res, next) => {
     if (req.path === '/api/payments/webhooks/razorpay') {
          return express.raw({ type: 'application/json', limit: '10mb' })(req, res, next);
     }
     express.json({ limit: '10mb' })(req, res, next);
});
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser());

if (config.NODE_ENV === 'development') {
     app.use(morgan('dev'));
}

app.get('/health', (req, res) => {
     res.status(200).json({
          success: true,
          message: 'API Gateway is running',
          timestamp: new Date().toISOString(),
          environment: config.NODE_ENV,
     });
});

app.use('/api', routes);

app.use(notFound);
app.use(errorHandler);

let shutdownStarted = false;
const gracefulShutdown = (signal, exitCode = 0) => {
     if (shutdownStarted) return;
     shutdownStarted = true;
     logger.info(`Received ${signal}, closing server gracefully...`);
     const forceExitTimer = setTimeout(() => {
          logger.error('Forced shutdown after timeout');
          process.exit(1);
     }, 30000);
     server.close(async (err) => {
          if (err) {
               logger.error('Error closing HTTP server:', err);
               exitCode = 1;
          } else {
               logger.info('HTTP server closed');
          }
          try {
               await RedisClient.closeConnection();
               logger.info('Redis cleanup completed');
          } catch (error) {
               logger.error('Redis cleanup failed:', error);
               exitCode = 1;
          }
          clearTimeout(forceExitTimer);
          process.exit(exitCode);
     });
};
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
const server = app.listen(config.PORT, () => {
     logger.info(`API Gateway running on port ${config.PORT} in ${config.NODE_ENV} mode`);
});
process.on('unhandledRejection', (err) => {
     logger.error('Unhandled Rejection:', err);
     gracefulShutdown('unhandledRejection', 1);
});

module.exports = app;
