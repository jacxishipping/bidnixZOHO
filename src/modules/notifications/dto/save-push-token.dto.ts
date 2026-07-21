import { IsOptional, IsString, MaxLength } from 'class-validator';

export class SavePushTokenDto {
  @IsString()
  @MaxLength(512)
  token!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  platform?: string;
}
