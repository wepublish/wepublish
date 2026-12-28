import { ArgsType, Field, ObjectType, registerEnumType } from '@nestjs/graphql';

export enum AiSettingCheckStatus {
  OK = 'OK',
  MISSING_KEY = 'MISSING_KEY',
  KEY_NEEDED = 'KEY_NEEDED',
  INVALID_KEY = 'INVALID_KEY',
  NO_MODELS = 'NO_MODELS',
  UNREACHABLE = 'UNREACHABLE',
  FAILED = 'FAILED',
}

registerEnumType(AiSettingCheckStatus, {
  name: 'AISettingCheckStatus',
  description: 'What the AI service said to the key of an integration.',
  valuesMap: {
    OK: { description: 'The key is accepted and may use at least one model.' },
    MISSING_KEY: { description: 'No key is stored and none was passed.' },
    KEY_NEEDED: {
      description:
        'The stored key only goes to the stored url. Pass the key for another one.',
    },
    INVALID_KEY: { description: 'The service refuses the key.' },
    NO_MODELS: {
      description: 'The key is accepted but may not use any model.',
    },
    UNREACHABLE: { description: 'The service did not answer at its address.' },
    FAILED: { description: 'Anything else; see message.' },
  },
});

@ObjectType('AISettingCheck', {
  description: 'What came out when the key of an AI integration was tried.',
})
export class AiSettingCheck {
  @Field(() => AiSettingCheckStatus, {
    description: 'OK, or what is wrong.',
  })
  status!: AiSettingCheckStatus;

  @Field(() => [String], {
    description: 'The ids of the models the key may use, sorted.',
  })
  models!: string[];

  @Field(() => String, {
    nullable: true,
    description:
      'The address that accepted the key. For We.Assist without a url this tells the gateway from chat.wepublish.cloud.',
  })
  url!: string | null;

  @Field(() => String, {
    nullable: true,
    description: 'What the service answered when the check did not succeed.',
  })
  message!: string | null;
}

@ArgsType()
export class AiSettingCheckArgs {
  @Field({ description: 'The id of the AI integration.' })
  id!: string;

  @Field(() => String, {
    nullable: true,
    description: 'A key that is not saved yet. Empty checks the stored key.',
  })
  apiKey?: string | null;

  @Field(() => String, {
    nullable: true,
    description:
      'An address that is not saved yet. Left out, the stored url is checked; empty checks the address of the service itself.',
  })
  url?: string | null;
}
