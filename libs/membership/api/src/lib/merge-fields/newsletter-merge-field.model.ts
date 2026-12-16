import { Field, InputType, Int, ObjectType } from '@nestjs/graphql';

@ObjectType({
  description:
    'A merge field (D8): its value for a reader comes from the expression; newsletters and the Mailchimp sync read the same definitions.',
})
export class NewsletterMergeFieldDefinition {
  @Field()
  id!: string;

  @Field()
  createdAt!: Date;

  @Field()
  modifiedAt!: Date;

  @Field({ description: 'The tag without its delimiters, e.g. FNAME.' })
  tag!: string;

  @Field({ description: 'Shown in the tag picker.' })
  label!: string;

  @Field(() => String, { nullable: true })
  description?: string | null;

  @Field({ description: "The sync's expression, e.g. user.firstName." })
  expression!: string;

  @Field({
    description:
      'What a newsletter shows when the expression gives nothing. The sync writes «Unbekannt» instead.',
  })
  fallback!: string;

  @Field(() => Int)
  position!: number;
}

@InputType()
export class CreateNewsletterMergeFieldDefinitionInput {
  @Field()
  tag!: string;

  @Field()
  label!: string;

  @Field(() => String, { nullable: true })
  description?: string | null;

  @Field()
  expression!: string;

  @Field(() => String, { nullable: true })
  fallback?: string;
}

@InputType()
export class UpdateNewsletterMergeFieldDefinitionInput {
  @Field(() => String, { nullable: true })
  tag?: string;

  @Field(() => String, { nullable: true })
  label?: string;

  @Field(() => String, { nullable: true })
  description?: string | null;

  @Field(() => String, { nullable: true })
  expression?: string;

  @Field(() => String, { nullable: true })
  fallback?: string;
}
