import { Field, ObjectType, registerEnumType } from '@nestjs/graphql';
import { McpAccess } from '@prisma/client';

registerEnumType(McpAccess, {
  name: 'McpAccess',
  description: `How far a connection over /mcp may go.`,
  valuesMap: {
    read: { description: `Reading only (mcp:read).` },
    write: {
      description: `Changing data too (mcp:write). The most dangerous operations are blocked, which is no guarantee that the rest is harmless.`,
    },
    dangerous: {
      description: `Also accounts and roles, settings, mass mailings, billing runs and HTML code (mcp:dangerous). Secrets and sign-in stay blocked.`,
    },
  },
});

@ObjectType({
  description: `An OAuth client allowed to connect to /mcp, e.g. one Open WebUI instance.`,
})
export class McpClient {
  @Field(() => String)
  id!: string;

  @Field(() => Date)
  createdAt!: Date;

  @Field(() => String)
  name!: string;

  @Field(() => String, { description: `The OAuth client_id.` })
  clientId!: string;

  @Field(() => String, {
    description: `The one redirect URI the client may use, compared exactly.`,
  })
  redirectUri!: string;

  @Field(() => McpAccess, {
    description: `The most a user can allow this client; each user chooses up to it when connecting.`,
  })
  maxAccess!: McpAccess;

  @Field(() => Boolean, {
    description: `Keeps personal data (names, addresses, emails, birthdays, notes) from this client, for everyone who connects it and at every level. If it is off, each connection still starts with the privacy mode on and the person may switch it off. Plans, dates, amounts and other figures stay readable.`,
  })
  enforcePrivacyMode!: boolean;

  @Field(() => Date, {
    nullable: true,
    description: `Set once the client was revoked; its tokens stopped working then.`,
  })
  revokedAt?: Date | null;

  @Field(() => Date, {
    nullable: true,
    description: `Set while an admin has paused the client (pauseMcpClient): /mcp runs nothing for its connections until it is resumed, but they stay.`,
  })
  pausedAt?: Date | null;
}

@ObjectType()
export class CreatedMcpClient {
  @Field(() => McpClient)
  client!: McpClient;

  @Field(() => String, {
    description: `Shown once: only its hash is stored.`,
  })
  clientSecret!: string;
}

@ObjectType({
  description: `A person's running connection to /mcp. One per person and client.`,
})
export class McpConnection {
  @Field(() => String)
  id!: string;

  @Field(() => String, { description: `The OAuth client_id.` })
  clientId!: string;

  @Field(() => String)
  clientName!: string;

  @Field(() => Date, {
    nullable: true,
    description: `Set while an admin has paused the client: the connection stays, but the application can do nothing until the client is resumed.`,
  })
  clientPausedAt?: Date | null;

  @Field(() => McpAccess, {
    description: `What the person allowed when connecting.`,
  })
  access!: McpAccess;

  @Field(() => Boolean, {
    description: `Whether personal data is kept back: because the client enforces the privacy mode, or because the person left it on.`,
  })
  privacyMode!: boolean;

  @Field(() => String)
  userName!: string;

  @Field(() => String)
  userEmail!: string;

  @Field(() => Date)
  createdAt!: Date;

  @Field(() => Date, {
    description: `When the person has to sign in and allow the client again.`,
  })
  expiresAt!: Date;

  @Field(() => Date, {
    description: `When the client last fetched a token; up to an hour before its last call.`,
  })
  lastUsedAt!: Date;
}

@ObjectType({
  description: `What a client needs to connect to this instance.`,
})
export class McpServerInfo {
  @Field(() => Boolean, {
    description: `Whether /mcp runs on this instance.`,
  })
  enabled!: boolean;

  @Field(() => String, {
    nullable: true,
    description: `The environment variable that keeps /mcp off: MCP_DISABLED, or HOST_URL or EDITOR_URL when missing or not a URL.`,
  })
  disabledBy?: string;

  @Field(() => Boolean, { description: `MCP_WRITE_ENABLED is on.` })
  writeEnabled!: boolean;

  @Field(() => String, { nullable: true })
  mcpUrl?: string;

  @Field(() => String, { nullable: true })
  issuer?: string;

  @Field(() => [String])
  scopes!: string[];
}

@ObjectType({
  description: `A client asking to connect for the signed-in user, as the consent page shows it.`,
})
export class McpAuthorizationRequest {
  @Field(() => String)
  clientName!: string;

  @Field(() => String, {
    description: `The host the browser returns to: where the client runs.`,
  })
  redirectHost!: string;

  @Field(() => [String], {
    description: `mcp:read, and mcp:write and mcp:dangerous if asked for and allowed.`,
  })
  scopes!: string[];

  @Field(() => Boolean, {
    description: `Whether an admin enforces the privacy mode for this client. If not, the person may switch it off for their own connection.`,
  })
  enforcePrivacyMode!: boolean;

  @Field(() => String, { description: `Where "Deny" sends the browser.` })
  abortUrl!: string;
}

@ObjectType()
export class McpAuthorizationApproval {
  @Field(() => String, {
    description: `Send the browser here; it finishes the connection at the API.`,
  })
  redirectUrl!: string;
}
