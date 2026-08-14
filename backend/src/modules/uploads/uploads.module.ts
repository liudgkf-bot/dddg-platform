import { Module } from '@nestjs/common';
import { CleanupService } from './cleanup.service';
import { UploadsController } from './uploads.controller';

@Module({
  controllers: [UploadsController],
  providers: [CleanupService],
  exports: [CleanupService],
})
export class UploadsModule {}
