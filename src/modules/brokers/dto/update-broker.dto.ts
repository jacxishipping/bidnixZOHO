import { IsOptional, IsUUID } from 'class-validator';

export class UpdateBrokerDto {
  @IsOptional()
  @IsUUID()
  userId?: string;

  @IsOptional()
  @IsUUID()
  dealerId?: string;
}
