import { IsUUID } from 'class-validator';

export class DeleteAuctionAccountDto {
  @IsUUID()
  id!: string;
}
