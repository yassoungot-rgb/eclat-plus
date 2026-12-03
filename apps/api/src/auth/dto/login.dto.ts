import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'superadmin' })
  @IsString()
  @IsNotEmpty()
  username!: string;

  @ApiProperty({ example: 'super123' })
  @IsString()
  @MinLength(4)
  password!: string;
}
