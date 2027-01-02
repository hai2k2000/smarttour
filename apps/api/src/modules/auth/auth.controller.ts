import { Body, Controller, Get, Headers, HttpCode, Ip, NotFoundException, Param, Post, Put, Query, Req, Res, UnauthorizedException } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthCookieResponse, clearAuthCookie, setAuthCookie } from './auth-cookie';
import { AuthService } from './auth.service';
import { randomBytes } from 'crypto';
import { cookieValue, didiWorkSsoConfig, SSO_STATE_COOKIE, verifyDidiWorkServiceToken, verifyDidiWorkSsoCode } from './auth-sso';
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

type SsoCookieOptions = { httpOnly: true; secure: boolean; sameSite: 'lax'; path: string; maxAge?: number };
type SsoResponse = AuthCookieResponse & {
  redirect(status: number, url: string): unknown;
  cookie(name: string, value: string, options: SsoCookieOptions): unknown;
  clearCookie(name: string, options: SsoCookieOptions): unknown;
};

function ssoCookieOptions(): SsoCookieOptions {
  return { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/api/auth/sso' };
}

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

  // Bắt đầu vào SmartTour bằng tài khoản DiDi Work: ghi state vào cookie rồi sang DiDi Work xin mã.
  @Get('sso/didi-work')
  @Public()
  didiWorkSsoStart(@Res() response: SsoResponse) {
    const config = didiWorkSsoConfig();
    if (!config) throw new NotFoundException('Chưa cấu hình kết nối DiDi Work');
    const state = randomBytes(24).toString('base64url');
    response.cookie(SSO_STATE_COOKIE, state, { ...ssoCookieOptions(), maxAge: 600_000 });
    return response.redirect(302, `${config.url}/api/smarttour/authorize?state=${state}`);
  }

  // DiDi Work chuyển về đây kèm mã một lần; đúng thì mở phiên SmartTour cho tài khoản đã được ghép.
  @Get('sso/didi-work/callback')
  @Public()
  async didiWorkSsoCallback(
    @Req() request: AuthRequest,
    @Query('code') code: string | undefined,
    @Ip() ip: string,
    @Res() response: SsoResponse,
  ) {
    const web = String(process.env.SMARTTOUR_WEB_URL || '').split(',')[0].trim().replace(/\/+$/, '');
    const config = didiWorkSsoConfig();
    if (!config) throw new NotFoundException('Chưa cấu hình kết nối DiDi Work');
    const state = cookieValue(request.headers.cookie, SSO_STATE_COOKIE);
    response.clearCookie(SSO_STATE_COOKIE, ssoCookieOptions());
    const profile = verifyDidiWorkSsoCode(code, state, config.secret);
    if (!profile) return response.redirect(302, `${web}/login?sso=invalid`);
    const result = await this.service.ssoLogin(profile, { headers: request.headers, ip });
    if (result === 'confirm') return response.redirect(302, `${web}/login?sso=confirm`);
    if (!result) return response.redirect(302, `${web}/login?sso=unlinked`);
    this.setSessionCookie(response, result);
    return response.redirect(302, `${web}/login?sso=done`);
  }

  // DiDi Work báo khi một người bị khoá, bị đặt lại mật khẩu hoặc đăng xuất: thoát mọi phiên SmartTour của người đó.
  @Post('sso/didi-work/revoke')
  @Public()
  @HttpCode(200)
  didiWorkRevoke(@Headers('authorization') authorization: string | undefined, @Body() body: { username?: unknown; userId?: unknown; before?: unknown }) {
    const config = didiWorkSsoConfig();
    if (!config) throw new NotFoundException('Chưa cấu hình kết nối DiDi Work');
    if (!verifyDidiWorkServiceToken(authorization, config.secret)) throw new UnauthorizedException('Token DiDi Work không hợp lệ');
    return this.service.revokeSsoSessions({
      username: typeof body?.username === 'string' ? body.username.toLowerCase() : '',
      userId: typeof body?.userId === 'string' ? body.userId : undefined,
      before: typeof body?.before === 'number' && Number.isFinite(body.before) && body.before > 0 ? new Date(Math.min(body.before, Date.now())) : undefined,
    });
  }

  // Lối sang DiDi Work từ menu SmartTour.
  @Get('sso/didi-work/open')
  @Public()
  didiWorkOpen(@Res() response: SsoResponse) {
    const config = didiWorkSsoConfig();
    if (!config) throw new NotFoundException('Chưa cấu hình kết nối DiDi Work');
    return response.redirect(302, config.url);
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
