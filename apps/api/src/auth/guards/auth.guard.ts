import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User, UserDocument } from '@price-tracker/database';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../decorators/current-user.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly reflector: Reflector,
    private readonly configService: ConfigService,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthenticatedUser }>();
    const authHeader = request.headers.authorization;
    const token = authHeader?.startsWith('Bearer ')
      ? authHeader.slice(7)
      : undefined;

    if (!token) {
      throw new UnauthorizedException('Authentication required');
    }

    // try/catch covers ONLY the token check, so a database outage is not reported as 401
    let payload: { sub: string; ver: number };
    try {
      payload = await this.jwtService.verifyAsync<{ sub: string; ver: number }>(
        token,
        {
          algorithms: ['HS256'], // Strict allowlist (rejects alg: none & algorithm swaps)
          issuer: this.configService.get<string>(
            'JWT_ISSUER',
            'price-tracker-api',
          ),
          audience: this.configService.get<string>(
            'JWT_AUDIENCE',
            'price-tracker-clients',
          ),
        },
      );
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }

    // Tiny indexed lookup ensures "Log Out All Devices" takes effect instantly
    const user = await this.userModel
      .findById(payload.sub)
      .select('tokenVersion role')
      .lean();

    if (!user || user.tokenVersion !== payload.ver) {
      throw new UnauthorizedException('Token revoked');
    }

    request.user = {
      userId: payload.sub,
      role: user.role,
      tokenVersion: user.tokenVersion,
    };
    return true;
  }
}
