import { AuctionAccountStatus, AuctionPlatform } from '@prisma/client';
import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CreateAuctionAccountDto {
  @IsOptional()
  @IsUUID()
  dealerId?: string;

  @IsEnum(AuctionPlatform)
  platform!: AuctionPlatform;

  @IsEmail()
  @IsNotEmpty()
  @MaxLength(255)
  email!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  password!: string;

  @IsEnum(AuctionAccountStatus)
  @IsOptional()
  status?: AuctionAccountStatus;
}
