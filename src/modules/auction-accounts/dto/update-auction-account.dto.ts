import { AuctionAccountStatus, AuctionPlatform } from '@prisma/client';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class UpdateAuctionAccountDto {
  @IsEnum(AuctionPlatform)
  @IsOptional()
  platform?: AuctionPlatform;

  @IsEmail()
  @IsOptional()
  @MaxLength(255)
  email?: string;

  @IsString()
  @IsOptional()
  @MaxLength(255)
  password?: string;

  @IsEnum(AuctionAccountStatus)
  @IsOptional()
  status?: AuctionAccountStatus;

  @IsBoolean()
  @IsOptional()
  isDefault?: boolean;

  @IsUUID()
  @IsOptional()
  dealerId?: string;
}
