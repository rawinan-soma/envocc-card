import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';

const LIFETIME = '5m';

// The token a correct QR password gives: it opens the public card page of one
// holder until it expires. Nothing is stored, so visitors do not affect each
// other's tokens.
@Injectable()
export class CardTokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  // Not the session secret itself, so neither token works as the other.
  private get secret() {
    return `${this.config.getOrThrow<string>('ACCESS_TOKEN_SECRET')}:card-page`;
  }

  issue(holderId: number) {
    return this.jwt.sign(
      { holderId },
      { secret: this.secret, expiresIn: LIFETIME },
    );
  }

  // null when the token is missing, wrong or expired.
  holderOf(token?: string) {
    try {
      return this.jwt.verify<{ holderId: number }>(token ?? '', {
        secret: this.secret,
      }).holderId;
    } catch {
      return null;
    }
  }
}
