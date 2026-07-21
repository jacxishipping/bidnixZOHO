import { IsEnum, IsNumber, IsOptional, Max, Min } from 'class-validator';

export enum BrowserlessViewerInteractionType {
  CLICK = 'click',
  SCROLL = 'scroll',
}

export class BrowserlessViewerInteractionDto {
  @IsEnum(BrowserlessViewerInteractionType)
  type!: BrowserlessViewerInteractionType;

  @IsOptional()
  @IsNumber()
  @Min(0)
  x?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  y?: number;

  @IsOptional()
  @IsNumber()
  @Min(-5000)
  @Max(5000)
  deltaY?: number;
}
