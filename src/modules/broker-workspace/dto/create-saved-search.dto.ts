import { IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateSavedSearchDto {
  @IsString()
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsObject()
  filters?: Record<string, string | boolean | number | null>;
}
