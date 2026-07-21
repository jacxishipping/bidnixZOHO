import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class ToggleWatchlistDto {
  @IsUUID()
  vehicleId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
