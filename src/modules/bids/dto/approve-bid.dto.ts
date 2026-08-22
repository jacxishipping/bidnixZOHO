import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class ApproveBidDto {
  @IsBoolean()
  approved!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
