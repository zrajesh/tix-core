const { producer, connectProducer } = require('../../config/kafka');

const logger = require('../../config/logger');
const path = require('path');

const { KAFKA_TOPICS } = require(
  path.join(process.cwd(), 'shared', 'constants', 'kafka-topics')
);

class AdminProducer {
  constructor() {
    this.isInitialized = false;
  }

  async initialize() {
    if (!producer) {
      throw new Error('Kafka producer is not configured');
    }
    if (this.isInitialized) {
      return true;
    }
    const connected = await connectProducer();
    if (!connected) {
      throw new Error('Kafka producer connection failed');
    }
    this.isInitialized = true;
    return true;
  }
  async sendMessage(topic, key, value) {
    try {
      await this.initialize();
      const result = await producer.send({
        topic,
        messages: [
          {
            key: key || `${topic}-${Date.now()}`,
            value: JSON.stringify(value),
            timestamp: Date.now().toString(),
          },
        ],
      });
      logger.info(`Message sent to topic: ${topic}`, {
        key,
        partition: result[0].partition,
        offset: result[0].offset,
      });
      return result;
    } catch (error) {
      logger.error(`Failed to send message to topic: ${topic}`, {
        error: error.message,
        key,
      });
      throw error;
    }
  }
  async publishStationCreated(station) {
    return this.sendMessage(
      KAFKA_TOPICS.ADMIN_EVENTS,
      `station-${station.id}`,
      {
        eventType: 'STATION_CREATED',
        data: station,
        timestamp: new Date().toISOString(),
      }
    );
  }

  async publishTrainCreated(trainData) {
    return this.sendMessage(
      KAFKA_TOPICS.ADMIN_EVENTS,
      `train-${trainData.id}`,
      {
        eventType: 'TRAIN_CREATED',
        data: trainData,
        timestamp: new Date().toISOString(),
      }
    );
  }

  async publishRouteCreated(routeData) {
    return this.sendMessage(
      KAFKA_TOPICS.ADMIN_EVENTS,
      `route-${routeData.id}`,
      {
        eventType: 'ROUTE_CREATED',
        data: routeData,
        timestamp: new Date().toISOString(),
      }
    );
  }

  async publishScheduleCreated(scheduleData) {
    return this.sendMessage(
      KAFKA_TOPICS.ADMIN_EVENTS,
      `schedule-${scheduleData.scheduleId}`,
      {
        eventType: 'SCHEDULE_CREATED',
        data: scheduleData,
        timestamp: new Date().toISOString(),
      }
    );
  }

  async publishScheduleCancelled(schedule) {
    return this.sendMessage(
      KAFKA_TOPICS.ADMIN_EVENTS,
      `schedule-${schedule.id}`,
      {
        eventType: 'SCHEDULE_CANCELLED',
        data: schedule,
        timestamp: new Date().toISOString(),
      }
    );
  }
}

module.exports = new AdminProducer();