import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import * as argon2 from 'argon2';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Model, Types } from 'mongoose';
import {
  RefreshSession,
  RefreshSessionDocument,
  User,
  UserDocument,
} from '@price-tracker/database';
import { IUser } from '@price-tracker/shared';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';

// Single Argon2id policy tuned for OWASP 2026 minimum + 1 GB RAM safety!
const ARGON2_OPTIONS: argon2.HashOptions = {
  type: argon2.argon2id,
  memoryCost: 19456, // 19 MiB (safe on 1 GB RAM; default 64 MiB is too heavy)
  timeCost: 2,
  parallelism: 1,
};

const REFRESH_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
const ACCESS_TOKEN_EXPIRY = '15m';

interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  user: IUser;
}

@Injectable()
export class AuthService {
  private readonly issuer: string;
  private readonly audience: string;

  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(RefreshSession.name)
    private readonly sessionModel: Model<RefreshSessionDocument>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {
    this.issuer = this.configService.get<string>(
      'JWT_ISSUER',
      'price-tracker-api',
    );
    this.audience = this.configService.get<string>(
      'JWT_AUDIENCE',
      'price-tracker-clients',
    );
  }

  private normalizePassword(raw: string): string {
    // NFC ensures accented Polish characters (e.g. "ł", "ó", "ą") hash
    // identically across macOS, Windows, iOS, and Android keyboards!
    return raw.normalize('NFC');
  }

  private hashOpaqueToken(token: string): string {
    // Fast SHA-256 is ideal ONLY for high-entropy random tokens (never passwords!)
    return createHash('sha256').update(token).digest('hex');
  }

  private toPublicUser(user: UserDocument): IUser {
    return {
      _id: user._id.toString(),
      email: user.email,
      name: user.name,
      role: user.role,
    };
  }

  private async signAccessToken(user: UserDocument): Promise<string> {
    // Keep payload tiny and non-sensitive (NO email, NO name, NO passwordHash!)
    return this.jwtService.signAsync(
      {
        sub: user._id.toString(),
        role: user.role,
        ver: user.tokenVersion,
      },
      {
        algorithm: 'HS256',
        expiresIn: ACCESS_TOKEN_EXPIRY,
        issuer: this.issuer,
        audience: this.audience,
      },
    );
  }

  private async createRefreshSession(
    userId: Types.ObjectId,
    clientType: 'web' | 'mobile',
    familyId: string = randomUUID(),
  ): Promise<string> {
    const rawRefreshToken = randomBytes(64).toString('base64url');
    const tokenHash = this.hashOpaqueToken(rawRefreshToken);

    await this.sessionModel.create({
      userId,
      familyId,
      tokenHash,
      isUsed: false,
      clientType,
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    });

    return rawRefreshToken;
  }

  async register(
    dto: RegisterDto,
    clientType: 'web' | 'mobile',
  ): Promise<IssuedTokens> {
    const existing = await this.userModel.findOne({ email: dto.email }).lean();
    if (existing) {
      throw new ConflictException('An account with this email already exists');
    }

    const passwordHash = await argon2.hash(
      this.normalizePassword(dto.password),
      ARGON2_OPTIONS,
    );

    const user = await this.userModel.create({
      email: dto.email,
      name: dto.name,
      passwordHash,
      role: 'user',
      tokenVersion: 0,
    });

    const accessToken = await this.signAccessToken(user);
    const refreshToken = await this.createRefreshSession(user._id, clientType);

    return { accessToken, refreshToken, user: this.toPublicUser(user) };
  }

  async login(
    dto: LoginDto,
    clientType: 'web' | 'mobile',
  ): Promise<IssuedTokens> {
    // Explicitly ask Mongoose to include passwordHash (hidden by default!)
    const user = await this.userModel
      .findOne({ email: dto.email })
      .select('+passwordHash');

    if (!user) {
      // Never say "Email not found" — prevents attackers from checking which emails exist
      throw new UnauthorizedException('Invalid email or password');
    }

    const normalized = this.normalizePassword(dto.password);
    let isPasswordValid = false;

    try {
      // Argument order is ALWAYS (storedHash, plainPassword)!
      // Wrapped in try/catch because malformed hashes throw instead of returning false.
      isPasswordValid = await argon2.verify(user.passwordHash, normalized);
    } catch {
      isPasswordValid = false;
    }

    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    // Future-proofing: if you raise ARGON2_OPTIONS later, silently upgrade old hashes on login!
    if (argon2.needsRehash(user.passwordHash, ARGON2_OPTIONS)) {
      user.passwordHash = await argon2.hash(normalized, ARGON2_OPTIONS);
      await user.save();
    }

    const accessToken = await this.signAccessToken(user);
    const refreshToken = await this.createRefreshSession(user._id, clientType);

    return { accessToken, refreshToken, user: this.toPublicUser(user) };
  }

  async refresh(
    incomingRawToken: string | undefined,
    clientType: 'web' | 'mobile',
  ): Promise<IssuedTokens> {
    if (!incomingRawToken) {
      throw new UnauthorizedException('Missing refresh token');
    }

    const tokenHash = this.hashOpaqueToken(incomingRawToken);
    const session = await this.sessionModel.findOne({ tokenHash });

    if (!session || session.expiresAt < new Date()) {
      throw new UnauthorizedException('Session expired. Please sign in again.');
    }

    // REUSE DETECTION: If this token was already rotated once, assume token theft!
    if (session.isUsed) {
      await this.sessionModel.deleteMany({ familyId: session.familyId });
      throw new UnauthorizedException(
        'Security alert: session compromised. Please sign in again.',
      );
    }

    const user = await this.userModel.findById(session.userId);
    if (!user) {
      await this.sessionModel.deleteMany({ familyId: session.familyId });
      throw new UnauthorizedException('User account no longer exists');
    }

    // Mark current token as used (keeping it briefly enables reuse detection!)
    session.isUsed = true;
    await session.save();

    // Issue fresh pair under the same familyId
    const accessToken = await this.signAccessToken(user);
    const refreshToken = await this.createRefreshSession(
      user._id,
      clientType,
      session.familyId,
    );

    return { accessToken, refreshToken, user: this.toPublicUser(user) };
  }

  async logout(incomingRawToken: string | undefined): Promise<void> {
    if (!incomingRawToken) return;
    const tokenHash = this.hashOpaqueToken(incomingRawToken);
    const session = await this.sessionModel.findOne({ tokenHash });
    if (session) {
      await this.sessionModel.deleteMany({ familyId: session.familyId });
    }
  }

  async logoutAllDevices(userId: string): Promise<void> {
    await this.userModel.findByIdAndUpdate(userId, {
      $inc: { tokenVersion: 1 },
    });
    await this.sessionModel.deleteMany({ userId: new Types.ObjectId(userId) });
  }

  async getProfile(userId: string): Promise<IUser> {
    const user = await this.userModel.findById(userId);
    if (!user) throw new UnauthorizedException('User not found');
    return this.toPublicUser(user);
  }
}
