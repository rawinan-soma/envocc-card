import { IsNotEmpty, IsString } from 'class-validator';

export class ValidateQrcodeDto {
  @IsString()
  @IsNotEmpty()
  qrcode: string;

  @IsString()
  @IsNotEmpty()
  password: string;
}
