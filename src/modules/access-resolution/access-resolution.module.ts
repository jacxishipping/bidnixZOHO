import { Module } from '@nestjs/common';
import { AccessResolutionService } from './access-resolution.service';
import { DatabaseModule } from '../../database/database.module';

@Module({
  imports: [DatabaseModule],
  providers: [AccessResolutionService],
  exports: [AccessResolutionService],
})
export class AccessResolutionModule {}
