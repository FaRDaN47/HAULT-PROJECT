const http = require('http');
const app = require('./app');
const env = require('./config/env');
const socketServer = require('./sockets');
const escrowAutoRelease = require('./jobs/escrow-auto-release.job');
const logger = require('./utils/logger');

const server = http.createServer(app);

socketServer.init(server);
escrowAutoRelease.start();

server.listen(env.port, () => {
  logger.info(`HaulIt API listening on port ${env.port} (${env.nodeEnv})`);
});

process.on('unhandledRejection', (err) => {
  logger.error('Unhandled rejection:', err);
});
