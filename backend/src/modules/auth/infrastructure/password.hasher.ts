import { Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';

/** Argon2id password hashing — memory-hard, resistant to GPU cracking. */
@Injectable()
export class PasswordHasher {
  private readonly options: argon2.Options = {
    type: argon2.argon2id,
    memoryCost: 19456, // 19 MiB
    timeCost: 2,
    parallelism: 1,
  };

  hash(plain: string): Promise<string> {
    return argon2.hash(plain, this.options);
  }

  private dummy?: Promise<string>;

  /**
   * Verify against `hash`, or, when there is none, do the same amount of work
   * and return false.
   */
  async verifyOrDummy(
    hash: string | null | undefined,
    plain: string,
  ): Promise<boolean> {
    if (hash) return this.verify(hash, plain);
    this.dummy ??= this.hash('no such account');
    await this.verify(await this.dummy, plain);
    return false;
  }

  verify(hash: string, plain: string): Promise<boolean> {
    return argon2.verify(hash, plain);
  }
}
