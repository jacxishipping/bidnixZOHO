import { Global, Module } from '@nestjs/common';

import { AppConfigService } from '../config/app-config.service';
import { AppConfigModule } from '../config/config.module';

import { PrismaService } from './prisma.service';

@Global()
@Module({
  imports: [AppConfigModule],
  providers: [
    {
      provide: PrismaService,
      useFactory: (config: AppConfigService) => {
        return new PrismaService(config);
      },
      inject: [AppConfigService],
    },
  ],
  exports: [PrismaService],
})
export class DatabaseModule {}
