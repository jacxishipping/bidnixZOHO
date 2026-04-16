import { AuctionPlatform } from '@prisma/client';
import { IsEnum, IsNotEmpty, IsString, IsUUID, MaxLength } from 'class-validator';

export class CreateAuctionAccountDto {
  @IsUUID()
  dealerId!: string;

  @IsEnum(AuctionPlatform)
  platform!: AuctionPlatform;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  email!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  password!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  status!: string;
}
