import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { existsSync, mkdirSync } from 'fs';
import { join } from 'path';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.setGlobalPrefix('api/v1');
  app.enableCors(); // W1 放开跨域，生产环境收敛为白名单
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, transform: true }),
  );
  // 上传文件静态服务：路径基于启动目录，约定始终从 backend/ 目录启动
  const uploadsDir = join(process.cwd(), 'uploads');
  if (!existsSync(uploadsDir)) {
    mkdirSync(uploadsDir, { recursive: true });
  }
  app.useStaticAssets(uploadsDir, { prefix: '/uploads/', index: false });
  const port = Number(process.env.PORT) || 3000;
  await app.listen(port);
  console.log(`API running: http://localhost:${port}/api/v1`);
  console.log(`Uploads served from: ${uploadsDir}`);
}
bootstrap();
