import { Module } from '@nestjs/common';

import { ActivityModule } from '../activity/activity.module';
import { CustomerPoliciesController } from './customer-policies.controller';
import { CustomerPoliciesService } from './customer-policies.service';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';

@Module({
  imports: [ActivityModule],
  controllers: [CustomersController, CustomerPoliciesController],
  providers: [CustomersService, CustomerPoliciesService],
  exports: [CustomersService, CustomerPoliciesService],
})
export class CustomersModule {}
