import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class UpdateDealerDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsUUID()
  ownerId?: string;
}
