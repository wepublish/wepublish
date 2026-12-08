import { Injectable } from '@nestjs/common';
import { SecretCrypto } from '@wepublish/settings/api';

/**
 * Signing secrets are stored encrypted with the key the integration
 * credentials use (`APP_SECRET_KEY`). Created on first use, so an API without
 * that key still boots as long as it has no webhook to sign.
 */
@Injectable()
export class WebhookSecrets {
  private crypto?: SecretCrypto;

  encrypt(secret: string): string {
    return this.secretCrypto.encrypt(secret);
  }

  decrypt(stored: string): string {
    return this.secretCrypto.decrypt(stored);
  }

  private get secretCrypto() {
    return (this.crypto ??= new SecretCrypto());
  }
}
