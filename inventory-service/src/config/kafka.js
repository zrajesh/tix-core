const { Kafka, logLevel } = require('kafkajs');
const logger = require('./logger');
const { config } = require('.');
const brokers = (config.KAFKA_BROKER || 'localhost:9093')
     .split(',')
     .map((broker) => broker.trim())
     .filter(Boolean);
const isLocalKafka =
     brokers.length === 1 &&
     ['kafka:9092', 'localhost:9093'].includes(brokers[0]);
const kafkaOptions = {
     clientId: config.KAFKA_CLIENT_ID,
     brokers,
     logLevel: logLevel.ERROR,
     retry: {
          initialRetryTime: 300,
          retries: 8,
          maxRetryTime: 30000,
     },
};
// Local Docker Kafka uses PLAINTEXT.
// Hosted Kafka retains the existing SSL + SASL configuration.
if (!isLocalKafka) {
     kafkaOptions.ssl = {
          ca: [config.KAFKA_CA_CERT],
     };
     kafkaOptions.sasl = {
          mechanism: 'scram-sha-256',
          username: config.KAFKA_USERNAME,
          password: config.KAFKA_PASSWORD,
     };
}
const kafka = new Kafka(kafkaOptions);
// Producer (for publishing SEAT_AVAILABILITY_UPDATED)
const producer = kafka.producer({
     allowAutoTopicCreation: true,
     transactionTimeout: 30000,
     idempotent: true,
     maxInFlightRequests: 5,
     retry: {
          retries: 5,
     },
});
let isProducerConnected = false;
const connectProducer = async () => {
     if (!isProducerConnected) {
          await producer.connect();
          isProducerConnected = true;
          logger.info('Kafka producer connected');
     }
};
const disconnectProducer = async () => {
     if (isProducerConnected) {
          await producer.disconnect();
          isProducerConnected = false;
          logger.info('Kafka producer disconnected');
     }
};
const consumer = kafka.consumer({
     groupId: 'inventory-service-group',
     sessionTimeout: 30000,
     heartbeatInterval: 3000,
});
const disconnectConsumer = async () => {
     await consumer.disconnect();
     logger.info('Kafka consumer disconnected');
};
const disconnectAll = async () => {
     await disconnectProducer();
     await disconnectConsumer();
};
module.exports = {
     kafka,
     producer,
     consumer,
     connectProducer,
     disconnectProducer,
     disconnectConsumer,
     disconnectAll,
};
