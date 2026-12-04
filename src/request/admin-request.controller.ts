import {
  Body,
  Controller,
  Param,
  ParseIntPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { RequestService } from './request.service';
import type { RequestwithAdminData } from 'src/admin-auth/request-admin.interface';
import { StatusCreateDto } from './dto/status-create.dto';
import { RevertStatusDto } from './dto/revert-status.dto';
import { RejectRequestDto } from './dto/reject-request.dto';
import { JwtAccessGuardAdmin } from 'src/admin-auth/jwt-access.guard';

@UseGuards(JwtAccessGuardAdmin)
@Controller('admins')
export class AdminRequestController {
  constructor(private readonly requestService: RequestService) {}

  @Post('users/requests/update')
  async updateStatusHandler(
    @Req() request: RequestwithAdminData,
    @Body() updated: StatusCreateDto,
  ) {
    const approver = request.user.id;
    return await this.requestService.updateStatus(updated, approver);
  }

  @Post('users/:userId/requests/revert')
  async revertStatusHandler(
    @Req() request: RequestwithAdminData,
    @Param('userId', ParseIntPipe) userId: number,
    @Body() revert: RevertStatusDto,
  ) {
    const adminId = request.user.id;
    return await this.requestService.revertStatus(userId, revert, adminId);
  }

  @Post('users/:userId/requests/reject')
  async rejectRequestHandler(
    @Req() request: RequestwithAdminData,
    @Param('userId', ParseIntPipe) userId: number,
    @Body() reject: RejectRequestDto,
  ) {
    const adminId = request.user.id;
    return await this.requestService.rejectRequest(userId, reject, adminId);
  }
}
