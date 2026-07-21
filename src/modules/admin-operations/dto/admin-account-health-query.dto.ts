import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';

import { AuctionAccountQueryDto } from '../../auction-accounts/dto/auction-account-query.dto';

export class AdminAccountHealthQueryDto extends AuctionAccountQueryDto {
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  failedOnly?: boolean;
}
