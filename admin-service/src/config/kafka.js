
/*
     Kafka connection configuration for local Docker and deployed environments.
*/

const { Kafka, logLevel } = require('kafkajs');
const logger = require('./logger');
const { config } = require('.');

const kafkaBroker = config.KAFKA_BROKER
     ? config.KAFKA_BROKER.split(',').map((broker) => broker.trim()).filter(Boolean)
     : [];

const isLocalKafka = kafkaBroker.length === 1 && kafkaBroker[0] === 'kafka:9092';

const kafkaOptions = {
     clientId: config.KAFKA_CLIENT_ID,
     brokers: kafkaBroker,
     logLevel: logLevel.ERROR,
     retry: {
          initialRetryTime: 300,
          retries: 8,
          maxRetryTime: 30000,
     },
};

if (!isLocalKafka && kafkaBroker.length > 0) {
     if (!config.KAFKA_USERNAME || !config.KAFKA_PASSWORD) {
          throw new Error('Kafka SASL credentials are required for non-local Kafka');
     }

     kafkaOptions.ssl = {
          rejectUnauthorized: false,
     };

     kafkaOptions.sasl = {
          mechanism: 'scram-sha-256',
          username: config.KAFKA_USERNAME,
          password: config.KAFKA_PASSWORD,
     };
}

const kafka = kafkaBroker.length
     ? new Kafka(kafkaOptions)
     : null;

const producer = kafka
     ? kafka.producer({
          allowAutoTopicCreation: true,
          transactionTimeout: 30000,
          idempotent: true,
          maxInFlightRequests: 5,
          retry: {
               retries: 5,
          },
     })
     : null;

let isConnected = false;

const connectProducer = async () => {
     if (!producer) {
          logger.warn('Kafka broker not configured');
          return false;
     }

     if (isConnected) return true;

     try {
          await producer.connect();
          isConnected = true;
          logger.info('Kafka producer connected');
          return true;
     } catch (error) {
          logger.error('Kafka producer connection failed', {
               error: error.message,
          });
          return false;
     }
};

const disconnectProducer = async () => {
     if (producer && isConnected) {
          await producer.disconnect();
          isConnected = false;
          logger.info('Kafka producer disconnected');
     }
};

module.exports = {
     kafka,
     producer,
     connectProducer,
     disconnectProducer,
};
