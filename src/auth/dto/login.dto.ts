import { IsEmail, IsOptional, IsString, Matches, MinLength, ValidateIf } from 'class-validator';

export class LoginDto {
  @IsOptional()
  @IsEmail()
  email?: string;

  @ValidateIf((dto: LoginDto) => Boolean(dto.email))
  @IsString()
  @MinLength(8)
  password?: string;

  @IsOptional()
  @Matches(/^\d{8}$/, {
    message: 'brokerCode must be exactly 8 digits',
  })
  brokerCode?: string;

  @IsOptional()
  @Matches(/^(\d{6}|[A-Fa-f0-9]{10})$/, {
    message: 'mfaCode must be a 6-digit authenticator code or recovery code',
  })
  mfaCode?: string;
}
