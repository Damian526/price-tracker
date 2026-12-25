import { Body, Controller, Get, Headers, Post, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { IAuthResponse } from '@price-tracker/shared';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { Public } from './decorators/public.decorator';
import { CurrentUser } from './decorators/current-user.decorator';
import type { AuthenticatedUser } from './decorators/current-user.decorator';

const REFRESH_COOKIE_NAME = 'pt_refresh';
const REFRESH_COOKIE_MAX_AGE = 14 * 24 * 60 * 60 * 1000;

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  private getClientType(header?: string): 'web' | 'mobile' {
    return header === 'mobile' ? 'mobile' : 'web';
  }

  private getRefreshCookie(req: Request): string | undefined {
    // Express types req.cookies as `any`, so we say what is really inside
    const cookies = req.cookies as
      Record<string, string | undefined> | undefined;
    return cookies?.[REFRESH_COOKIE_NAME];
  }

  private setRefreshCookie(res: Response, token: string): void {
    res.cookie(REFRESH_COOKIE_NAME, token, {
      httpOnly: true, // Invisible to JavaScript (blocks XSS theft!)
      secure: process.env.NODE_ENV === 'production', // HTTPS only in AWS prod
      sameSite: 'lax', // Explicitly set (blocks cross-site form attacks)
      path: '/auth', // Sent ONLY to /auth/refresh and /auth/logout!
      maxAge: REFRESH_COOKIE_MAX_AGE,
    });
  }

  private clearRefreshCookie(res: Response): void {
    res.clearCookie(REFRESH_COOKIE_NAME, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/auth',
    });
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('register')
  async register(
    @Body() dto: RegisterDto,
    @Headers('x-client-type') clientHeader: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<IAuthResponse> {
    const clientType = this.getClientType(clientHeader);
    const result = await this.authService.register(dto, clientType);

    if (clientType === 'web') {
      this.setRefreshCookie(res, result.refreshToken);
      return { accessToken: result.accessToken, user: result.user };
    }
    return result; // Mobile receives refreshToken to save in expo-secure-store
  }

  @Public()
  @Throttle({ default: { limit: 8, ttl: 60000 } })
  @Post('login')
  async login(
    @Body() dto: LoginDto,
    @Headers('x-client-type') clientHeader: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<IAuthResponse> {
    const clientType = this.getClientType(clientHeader);
    const result = await this.authService.login(dto, clientType);

    if (clientType === 'web') {
      this.setRefreshCookie(res, result.refreshToken);
      return { accessToken: result.accessToken, user: result.user };
    }
    return result;
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Post('refresh')
  async refresh(
    @Req() req: Request,
    @Body() body: { refreshToken?: string },
    @Headers('x-client-type') clientHeader: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<IAuthResponse> {
    const clientType = this.getClientType(clientHeader);
    const incomingToken =
      clientType === 'mobile' ? body?.refreshToken : this.getRefreshCookie(req);

    try {
      const result = await this.authService.refresh(incomingToken, clientType);
      if (clientType === 'web') {
        this.setRefreshCookie(res, result.refreshToken);
        return { accessToken: result.accessToken, user: result.user };
      }
      return result;
    } catch (error) {
      if (clientType === 'web') this.clearRefreshCookie(res);
      throw error;
    }
  }

  @Public()
  @Post('logout')
  async logout(
    @Req() req: Request,
    @Body() body: { refreshToken?: string },
    @Headers('x-client-type') clientHeader: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const clientType = this.getClientType(clientHeader);
    const incomingToken =
      clientType === 'mobile' ? body?.refreshToken : this.getRefreshCookie(req);

    await this.authService.logout(incomingToken);
    if (clientType === 'web') this.clearRefreshCookie(res);
    return { success: true };
  }

  @Post('logout-all')
  async logoutAll(
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.logoutAllDevices(user.userId);
    this.clearRefreshCookie(res);
    return { success: true };
  }

  @Get('me')
  async getMe(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.getProfile(user.userId);
  }
}
