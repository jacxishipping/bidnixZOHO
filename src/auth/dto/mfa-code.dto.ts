import { IsString, Matches } from 'class-validator';

export class MfaCodeDto {
  @IsString()
  @Matches(/^(\d{6}|[A-Fa-f0-9]{10})$/, {
    message: 'code must be a 6-digit authenticator code or recovery code',
  })
  code!: string;
}
