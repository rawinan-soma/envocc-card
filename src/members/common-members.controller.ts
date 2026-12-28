import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { MembersService } from './members.service';
import { ValidateQrcodeDto } from './dto/validate-qrcode.dto';

@Controller('common')
export class CommonMembersController {
  constructor(private readonly memberService: MembersService) {}

  @Get('qrcode')
  async qrcodeExistHandler(@Query('qrcode_number') qrcode_number?: string) {
    return await this.memberService.getMemberByQrcode(qrcode_number);
  }

  @Post('qrcode/validate')
  async validateQrcodeHandler(@Body() { qrcode, password }: ValidateQrcodeDto) {
    return await this.memberService.validateQrCode(qrcode, password);
  }

  @Get('qrcode/verify')
  async verifyTokenHandler(@Query('token') token?: string) {
    return await this.memberService.verifyToken(token);
  }

  @Get('members/:userId')
  async getMemberByIdHandler(
    @Param('userId', ParseIntPipe) userId: number,
    @Query('token') token?: string,
  ) {
    return this.memberService.getMemberByToken(userId, token);
  }
}
