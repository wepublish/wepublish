import {
  Field,
  ObjectType,
  ArgsType,
  registerEnumType,
  PickType,
  PartialType,
  OmitType,
  InputType,
} from '@nestjs/graphql';
import { AIProviderType } from '@prisma/client';
import { SettingProvider } from './integration.model';

registerEnumType(AIProviderType, {
  name: 'AIProviderType',
  description: 'The service behind an AI integration.',
  valuesMap: {
    V0: { description: 'v0 by Vercel, which only writes HTML blocks.' },
    ANTHROPIC: { description: 'Claude by Anthropic.' },
    OPENAI: {
      description: 'OpenAI, or an OpenAI-compatible service at its own url.',
    },
    GEMINI: { description: 'Gemini by Google.' },
    WE_ASSIST: { description: 'We.Assist, the AI of We.Publish.' },
  },
});

@ObjectType({
  implements: () => [SettingProvider],
})
export class SettingAIProvider extends SettingProvider {
  @Field(type => AIProviderType)
  type!: AIProviderType;

  /** hide sensitive fields
  @Field({ nullable: true })
  apiKey?: string;
   **/

  @Field({ nullable: true })
  systemPrompt?: string;

  @Field({
    nullable: true,
    description: 'The model a chat integration answers with.',
  })
  model?: string;

  @Field({
    nullable: true,
    description:
      'Base url of the service, or of a compatible one: https:// and reachable from the public internet. Empty means the address of the service itself (for We.Assist the We.Publish AI gateway). A new url needs the apiKey again.',
  })
  url?: string;
}

@InputType()
export class SettingAIProviderFilter extends PartialType(
  PickType(SettingAIProvider, ['id', 'type', 'name'] as const, InputType),
  InputType
) {}

@ArgsType()
export class CreateSettingAIProviderInput extends OmitType(
  SettingAIProvider,
  ['id', 'type', 'createdAt', 'lastLoadedAt', 'modifiedAt'] as const,
  ArgsType
) {
  @Field()
  id!: string;

  @Field(type => AIProviderType)
  type!: AIProviderType;

  @Field({ nullable: true })
  webhookEndpointSecret?: string;

  @Field({ nullable: true })
  apiKey?: string;
}

@ArgsType()
export class UpdateSettingAIProviderInput extends PartialType(
  OmitType(CreateSettingAIProviderInput, ['type'] as const, ArgsType),
  ArgsType
) {}
