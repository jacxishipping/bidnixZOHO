import { IsOptional, IsString, MaxLength } from 'class-validator';

export class ImpersonateUserDto {
  @IsOptional()
  @IsString()
  @MaxLength(240)
  reason?: string;
}
