import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  app.enableCors(); // Enable CORS for the frontend client
  await app.listen(process.env.PORT ?? 3000, '0.0.0.0');
}
bootstrap();
