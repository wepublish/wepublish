import { ArgsType, Field, ObjectType } from '@nestjs/graphql';
import { GraphQLJSON } from 'graphql-type-json';

@ObjectType({
  description: `An entry of the Ginto accessibility guide, read from Ginto and cached.`,
})
export class GintoEntry {
  @Field()
  entryId!: string;

  @Field()
  name!: string;

  @Field(() => String, { nullable: true })
  address?: string | null;

  @Field(() => String, { nullable: true })
  zip?: string | null;

  @Field(() => String, { nullable: true })
  city?: string | null;

  @Field(() => String, { nullable: true })
  detailUrl?: string | null;

  @Field(() => GraphQLJSON, {
    description: `The accessibility ratings as Pro Infirmis pictograms, with the legacy numeric ids.`,
  })
  pictograms!: unknown;
}

@ArgsType()
export class GintoEntriesArgs {
  @Field({ description: `Text to search Ginto for, at least two characters.` })
  search!: string;
}
