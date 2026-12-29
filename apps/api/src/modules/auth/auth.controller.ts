import { BadRequestException, Body, Controller, Get, Headers, HttpCode, Ip, NotFoundException, Param, Post, Put, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthCookieResponse, clearAuthCookie, setAuthCookie } from './auth-cookie';
import { AuthService } from './auth.service';
import { didiWorkSsoCode, didiWorkSsoConfig, SSO_STATE_PATTERN } from './auth-sso';
import { AuthTokenHeaders, tokenFromHeaders } from './auth-token';
import { BootstrapAuthDto, ChangePasswordDto, CreateAuthRoleDto, CreateAuthUserDto, LoginAuthDto, UpdateAuthRoleDto, UpdateAuthUserDto } from './dto/auth.dto';
import { Public, RequirePermissions } from './permissions.decorator';

type AuthRequest = {
  headers: AuthTokenHeaders;
  user?: {
    id: string;
    branch?: string | null;
    department?: string | null;
    roles?: Array<{ role?: { status?: string; permissions?: Array<{ permission: string }> } }>;
  };
};

type SessionPayload = {
  token?: string;
  tokenType?: string;
  expiresAt?: Date | string;
};

@ApiTags('auth')
@ApiBearerAuth()
@Controller('auth')
export class AuthController {
  constructor(private readonly service: AuthService) {}

  @Post('bootstrap')
  @Public()
  async bootstrap(
    @Body() dto: BootstrapAuthDto,
    @Headers() headers: Record<string, string | string[] | undefined>,
    @Ip() ip: string,
    @Res({ passthrough: true }) response: AuthCookieResponse,
  ) {
    const result = await this.service.bootstrap(dto, { headers, ip });
    this.setSessionCookie(response, result);
    return this.publicSessionPayload(result);
  }

  @Post('login')
  @HttpCode(200)
  @Public()
  async login(
    @Body() dto: LoginAuthDto,
    @Headers() headers: Record<string, string | string[] | undefined>,
    @Ip() ip: string,
    @Res({ passthrough: true }) response: AuthCookieResponse,
  ) {
    const result = await this.service.login(dto, { headers, ip });
    this.setSessionCookie(response, result);
    return this.publicSessionPayload(result);
  }

  @Post('logout')
  @HttpCode(200)
  @Public()
  async logout(@Req() request: AuthRequest, @Res({ passthrough: true }) response: AuthCookieResponse) {
    try {
      return await this.service.logout(this.sessionToken(request), request.user?.id);
    } finally {
      clearAuthCookie(response);
    }
  }

  // Chuyển người đang đăng nhập SmartTour sang DiDi Work kèm mã dùng một lần; chưa đăng nhập thì về trang đăng nhập rồi quay lại.
  @Get('sso/didi-work')
  @Public()
  async didiWorkSso(
    @Req() request: AuthRequest,
    @Query('state') state: string | undefined,
    @Res() response: { redirect(status: number, url: string): unknown },
  ) {
    const config = didiWorkSsoConfig();
    if (!config) throw new NotFoundException('Chưa cấu hình kết nối DiDi Work');
    if (state === undefined) return response.redirect(302, `${config.url}/api/auth/smarttour`);
    if (!SSO_STATE_PATTERN.test(state)) throw new BadRequestException('state không hợp lệ');
    let user: { id: string; username?: string | null; name?: string | null };
    try {
      user = (await this.service.validateToken(this.sessionToken(request))).user;
    } catch {
      const web = String(process.env.SMARTTOUR_WEB_URL || '').split(',')[0].trim().replace(/\/+$/, '');
      return response.redirect(302, `${web}/login?next=${encodeURIComponent(`/api/auth/sso/didi-work?state=${state}`)}`);
    }
    return response.redirect(302, `${config.url}/api/auth/smarttour/callback?code=${didiWorkSsoCode(user, state, config.secret)}`);
  }

  @Get('me')
  me(@Req() request: AuthRequest) {
    return this.service.me(this.sessionToken(request));
  }

  @Post('change-password')
  @HttpCode(200)
  async changePassword(
    @Req() request: AuthRequest,
    @Body() dto: ChangePasswordDto,
    @Ip() ip: string,
    @Res({ passthrough: true }) response: AuthCookieResponse,
  ) {
    const result = await this.service.changePassword(request.user?.id, dto, this.sessionToken(request), { headers: request.headers, ip });
    this.setSessionCookie(response, result);
    return this.publicSessionPayload(result);
  }

  @Get('users')
  @RequirePermissions('auth.user.manage')
  users(@Req() request: AuthRequest) {
    return this.service.listUsers(request.user);
  }

  @Get('staff')
  staff() {
    return this.service.listStaff();
  }

  @Post('users')
  @RequirePermissions('auth.user.manage')
  createUser(@Body() dto: CreateAuthUserDto, @Req() request: AuthRequest) {
    return this.service.createUser(dto, request.user);
  }

  @Put('users/:id')
  @RequirePermissions('auth.user.manage')
  updateUser(@Param('id') id: string, @Body() dto: UpdateAuthUserDto, @Req() request: AuthRequest) {
    return this.service.updateUser(id, dto, request.user);
  }

  @Get('roles')
  @RequirePermissions('auth.role.manage')
  roles(@Req() request: AuthRequest) {
    return this.service.listRoles(request.user);
  }

  @Post('roles')
  @RequirePermissions('auth.role.manage')
  createRole(@Body() dto: CreateAuthRoleDto, @Req() request: AuthRequest) {
    return this.service.createRole(dto, request.user);
  }

  @Put('roles/:id')
  @RequirePermissions('auth.role.manage')
  updateRole(@Param('id') id: string, @Body() dto: UpdateAuthRoleDto, @Req() request: AuthRequest) {
    return this.service.updateRole(id, dto, request.user);
  }

  private setSessionCookie(response: AuthCookieResponse, result: SessionPayload | undefined) {
    if (result?.token && result.expiresAt) setAuthCookie(response, result.token, result.expiresAt);
  }

  private publicSessionPayload(result: SessionPayload | undefined) {
    if (!result) return result;
    const payload = { ...result };
    delete payload.token;
    delete payload.tokenType;
    return payload;
  }

  private sessionToken(request: AuthRequest) {
    return tokenFromHeaders(request.headers);
  }
}
