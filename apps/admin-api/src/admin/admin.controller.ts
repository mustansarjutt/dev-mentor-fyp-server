import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  ParseFilePipeBuilder,
  Patch,
  Post,
  Put,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { AdminCookieService } from './admin-cookie.service';
import { AVATAR_FILE_TYPES, AVATAR_MAX_BYTES } from './admin.constants';
import { AdminService } from './admin.service';
import type { AuthAdmin, AuthenticatedAdminRequest } from './admin.types';
import { CurrentAdmin } from './decorators/current-admin.decorator';
import { Public } from './decorators/public.decorator';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { AdminSeedGuard } from './guards/admin-seed.guard';

@Controller('admin')
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly adminCookie: AdminCookieService,
  ) {}

  @Public()
  @Post('seed')
  @UseGuards(AdminSeedGuard)
  seedAdmin() {
    return this.adminService.seedAdmin();
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async loginAdmin(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { accessToken, ...body } = await this.adminService.loginAdmin(dto);
    this.adminCookie.setAccessToken(res, accessToken);
    return body;
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(
    @Req() request: AuthenticatedAdminRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const body = await this.adminService.logout(request.adminToken);
    this.adminCookie.clearAccessToken(res);
    return body;
  }

  @Patch('change-password')
  changePassword(
    @CurrentAdmin('id') adminId: string,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.adminService.changePassword(adminId, dto);
  }

  @Put('avatar')
  @UseInterceptors(
    FileInterceptor('avatar', {
      limits: { fileSize: AVATAR_MAX_BYTES, files: 1 },
    }),
  )
  updateAvatar(
    @CurrentAdmin() admin: AuthAdmin,
    @UploadedFile(
      new ParseFilePipeBuilder()
        .addFileTypeValidator({
          fileType: AVATAR_FILE_TYPES,
          errorMessage: 'Avatar must be a JPEG, PNG or WebP image',
        })
        .build(),
    )
    file: Express.Multer.File,
  ) {
    return this.adminService.updateAvatar(admin, file);
  }

  @Delete('avatar')
  removeAvatar(@CurrentAdmin() admin: AuthAdmin) {
    return this.adminService.removeAvatar(admin);
  }
}
