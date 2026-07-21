import { IsString, Matches, MinLength } from 'class-validator';

export class DisableMfaDto {
  @IsString()
  @MinLength(8)
  password!: string;

  @IsString()
  @Matches(/^(\d{6}|[A-Fa-f0-9]{10})$/, {
    message: 'code must be a 6-digit authenticator code or recovery code',
  })
  code!: string;
}
