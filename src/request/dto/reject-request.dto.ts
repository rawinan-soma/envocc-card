import { IsNumber, IsOptional, IsString } from 'class-validator';

export class RejectRequestDto {
  @IsNumber()
  current_status: number;

  @IsOptional()
  @IsString()
  description?: string;
}
