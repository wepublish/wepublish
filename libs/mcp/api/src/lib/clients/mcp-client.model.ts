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
      description: `Everything the user may do, with nothing blocked (mcp:dangerous).`,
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

  @Field(() => Date, {
    nullable: true,
    description: `Set once the client was revoked; its tokens stopped working then.`,
  })
  revokedAt?: Date | null;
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
  description: `What a client needs to connect to this instance.`,
})
export class McpServerInfo {
  @Field(() => Boolean, {
    description: `Whether /mcp runs on this instance; MCP_DISABLED turns it off.`,
  })
  enabled!: boolean;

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

  @Field(() => String, { description: `The host of this instance.` })
  instance!: string;

  @Field(() => [String], {
    description: `mcp:read, and mcp:write and mcp:dangerous if asked for and allowed.`,
  })
  scopes!: string[];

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
