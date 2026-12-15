import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';

async function bootstrap() {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    AppModule,
    {
      transport: Transport.RMQ,
      options: {
        urls: [process.env.RABBITMQ_URL || 'amqp://localhost:5672'],
        queue: 'scrape',
        prefetchCount: 1,
        noAck: false,
        queueOptions: { durable: true },
      },
    },
  );

  // close RABBITMQ connection when docker stops container
  app.enableShutdownHooks();
  await app.listen();
}
void bootstrap();
