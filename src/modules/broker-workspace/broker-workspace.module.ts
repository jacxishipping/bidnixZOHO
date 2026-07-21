import { Module } from '@nestjs/common';

import { ActivityModule } from '../activity/activity.module';
import { BrokerWorkspaceController } from './broker-workspace.controller';
import { BrokerWorkspaceService } from './broker-workspace.service';

@Module({
  imports: [ActivityModule],
  controllers: [BrokerWorkspaceController],
  providers: [BrokerWorkspaceService],
  exports: [BrokerWorkspaceService],
})
export class BrokerWorkspaceModule {}
