import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // add standard HTTP security headers
  app.use(helmet());

  // enforce dto validation and strip unknown fields
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const allowedOrigins = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',').map((origin) => origin.trim())
    : '*';
  app.enableCors({ origin: allowedOrigins });

  // close DB & RABBITMQ connections when docker stops container
  app.enableShutdownHooks();

  await app.listen(process.env.PORT ?? 4000);
  console.log(`API running on ${process.env.PORT}`);
}
void bootstrap();
