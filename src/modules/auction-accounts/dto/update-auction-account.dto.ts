import { AuctionPlatform } from '@prisma/client';
import { IsBoolean, IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class UpdateAuctionAccountDto {
  @IsEnum(AuctionPlatform)
  @IsOptional()
  platform?: AuctionPlatform;

  @IsString()
  @IsOptional()
  @MaxLength(255)
  email?: string;

  @IsString()
  @IsOptional()
  @MaxLength(255)
  password?: string;

  @IsString()
  @IsOptional()
  @MaxLength(30)
  status?: string;

  @IsBoolean()
  @IsOptional()
  isDefault?: boolean;

  @IsUUID()
  @IsOptional()
  dealerId?: string;
}
