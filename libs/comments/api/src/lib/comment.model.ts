import {
  ArgsType,
  Field,
  InputType,
  Int,
  ObjectType,
  PartialType,
  PickType,
  registerEnumType,
} from '@nestjs/graphql';
import {
  CommentAuthorType,
  CommentItemType,
  CommentRejectionReason,
  CommentState,
} from '@prisma/client';
import { ChallengeInput } from '@wepublish/challenge/api';
import { Image } from '@wepublish/image/api';
import { GraphQLRichText } from '@wepublish/richtext/api';
import { Tag } from '@wepublish/tag/api';
import { HasOptionalUser } from '@wepublish/user/api';
import {
  CURSOR_ID_DESCRIPTION,
  PaginatedType,
  SortOrder,
  TAKE_DESCRIPTION,
} from '@wepublish/utils/api';
import {
  CalculatedRating,
  CommentRating,
  OverriddenRating,
  OverriddenRatingInput,
} from './rating-system/rating-system.model';
import type { RichtextJSONDocument } from '@wepublish/richtext';

registerEnumType(CommentAuthorType, {
  name: 'CommentAuthorType',
  valuesMap: {
    team: { description: 'Written by staff in the editor.' },
    author: { description: 'Not used: no comment gets this type.' },
    verifiedUser: { description: 'Written by a signed-in reader.' },
    guestUser: { description: 'Written without signing in.' },
  },
});
registerEnumType(CommentItemType, {
  name: 'CommentItemType',
});
registerEnumType(CommentState, {
  name: 'CommentState',
  valuesMap: {
    approved: { description: 'Public.' },
    pendingApproval: { description: 'Waits for staff; not public.' },
    pendingUserChanges: {
      description: 'Sent back to the writer for changes; not public.',
    },
    rejected: { description: 'Refused; not public.' },
  },
});
registerEnumType(CommentRejectionReason, {
  name: 'CommentRejectionReason',
});

export enum CommentSort {
  Rating = 'Rating',
  CreatedAt = 'CreatedAt',
  ModifiedAt = 'ModifiedAt',
}
registerEnumType(CommentSort, {
  name: 'CommentSort',
  valuesMap: {
    Rating: {
      description:
        'Only works in commentsForItem; the query comments sorts by ModifiedAt instead.',
    },
    CreatedAt: {
      description:
        'Only works in the query comments; commentsForItem then has no fixed order.',
    },
    ModifiedAt: {
      description:
        'Only works in the query comments; commentsForItem then has no fixed order.',
    },
  },
});

@ObjectType()
export class CommentRevision {
  @Field(() => String, { nullable: true })
  title?: string;

  @Field(() => String, { nullable: true })
  lead?: string;

  @Field(() => GraphQLRichText, { nullable: true })
  text?: RichtextJSONDocument[];

  @Field(() => Date)
  createdAt!: Date;
}

@InputType()
export class CommentRevisionInput extends PickType(
  CommentRevision,
  ['title', 'lead', 'text'] as const,
  InputType
) {}

@ObjectType({
  implements: [HasOptionalUser],
})
export class Comment extends HasOptionalUser {
  @Field()
  id!: string;
  @Field(() => Date)
  createdAt!: Date;
  @Field(() => Date)
  modifiedAt!: Date;

  @Field({ description: 'Id of the article or page, see itemType.' })
  itemID!: string;
  @Field(() => CommentItemType)
  itemType!: CommentItemType;

  @Field(() => CommentState)
  state!: CommentState;
  @Field(() => CommentRejectionReason, {
    nullable: true,
    description: 'Also set when the comment was sent back for changes.',
  })
  rejectionReason?: CommentRejectionReason;
  @Field(() => CommentAuthorType)
  authorType!: CommentAuthorType;
  @Field(() => String, {
    nullable: true,
    description: 'Shown next to the name if the user has no flair.',
  })
  source?: string;

  @Field(() => [Tag])
  tags!: Tag[];
  @Field(() => Boolean, { nullable: true })
  featured?: boolean;

  @Field(() => String, {
    nullable: true,
    description: 'The comment this one answers.',
  })
  parentID?: string;
  @Field(() => Comment, { nullable: true })
  parentComment?: Comment;

  @Field(() => String, { nullable: true })
  guestUsername?: string;
  @Field(() => String, { nullable: true })
  guestUserImageID?: string;
  @Field(() => Image, { nullable: true })
  guestUserImage?: Image;

  @Field(() => [CommentRevision])
  revisions!: CommentRevision[];

  @Field(() => String, { nullable: true })
  title?: string;
  @Field(() => String, { nullable: true })
  lead?: string;
  @Field(() => GraphQLRichText, { nullable: true })
  text?: RichtextJSONDocument[];

  @Field(() => [Comment], {
    description:
      'The answers, oldest first. Only commentsForItem fills this; in the query comments it is always empty.',
  })
  children!: Comment[];

  @Field()
  url?: string;
  @Field(() => [CalculatedRating], {
    description: 'Computed from the votes, without overriddenRatings.',
  })
  calculatedRatings!: CalculatedRating[];
  @Field(() => [CommentRating], {
    description: 'Ratings by the user who asks.',
  })
  userRatings!: CommentRating[];
  @Field(() => [OverriddenRating], {
    description:
      'Set by staff; the website shows them instead of calculatedRatings.',
  })
  overriddenRatings!: OverriddenRating[];
}

@ObjectType()
export class PaginatedComments extends PaginatedType(Comment) {}

@InputType()
export class CommentFilter {
  @Field(() => [CommentState], {
    nullable: true,
    description: 'Any of these. An empty list finds nothing.',
  })
  states?: CommentState[];
  @Field(() => [String], {
    nullable: true,
    description: 'Tag ids; matches comments with any of them.',
  })
  tags?: string[];
  @Field(() => CommentItemType, { nullable: true })
  itemType?: CommentItemType;
  @Field({ nullable: true, description: 'Id of the article or page.' })
  itemID?: string;
  @Field({ nullable: true, description: 'The same as itemID.' })
  item?: string;
}

@ArgsType()
export class CommentListArgs {
  @Field(type => CommentFilter, { nullable: true })
  filter?: CommentFilter;

  @Field(type => CommentSort, {
    nullable: true,
    defaultValue: CommentSort.ModifiedAt,
  })
  sort?: CommentSort;

  @Field(type => SortOrder, {
    nullable: true,
    defaultValue: SortOrder.Descending,
  })
  order?: SortOrder;

  @Field(type => Int, {
    nullable: true,
    defaultValue: 10,
    description: TAKE_DESCRIPTION,
  })
  take?: number;

  @Field(type => Int, { nullable: true, defaultValue: 0 })
  skip?: number;

  @Field({ nullable: true, description: CURSOR_ID_DESCRIPTION })
  cursorId?: string;
}

@ArgsType()
export class CommentsForItemArgs extends PickType(
  CommentListArgs,
  [] as const,
  ArgsType
) {
  @Field(type => CommentSort, {
    nullable: true,
    defaultValue: CommentSort.Rating,
  })
  sort?: CommentSort;
  @Field(type => SortOrder, {
    nullable: true,
    defaultValue: SortOrder.Descending,
  })
  order?: SortOrder;

  @Field()
  itemId!: string;
  @Field(() => CommentItemType)
  itemType!: CommentItemType;
}

@ArgsType()
export class CreateCommentInput extends PickType(
  Comment,
  ['text', 'lead', 'itemID', 'parentID', 'itemType'] as const,
  ArgsType
) {
  @Field(type => [String], { nullable: true })
  tagIds?: string[];

  @Field({
    nullable: true,
    defaultValue: false,
    description: 'true: public at once. Otherwise it waits for approval.',
  })
  publish?: boolean;
}

@ArgsType()
export class UpdateCommentInput extends PartialType(
  PickType(
    Comment,
    [
      'userID',
      'guestUsername',
      'guestUserImageID',
      'featured',
      'source',
    ] as const,
    ArgsType
  ),
  ArgsType
) {
  @Field()
  id!: string;

  @Field(type => [String], { nullable: true })
  tagIds?: string[];

  @Field(type => CommentRevisionInput, { nullable: true })
  revision?: CommentRevisionInput;

  @Field(type => [OverriddenRatingInput], { nullable: true })
  ratingOverrides?: OverriddenRatingInput[];
}

@ArgsType()
export class AddUserCommentInput {
  @Field(() => String, { nullable: true })
  parentID?: string;

  @Field(() => String, { nullable: true })
  guestUsername?: string;

  @Field(() => ChallengeInput, { nullable: true })
  challenge?: ChallengeInput;

  @Field()
  itemID!: string;

  @Field(() => CommentItemType)
  itemType!: CommentItemType;

  @Field(() => String, { nullable: true })
  title?: string;

  @Field(() => GraphQLRichText)
  text!: RichtextJSONDocument;
}

@ArgsType()
export class UpdateUserCommentInput {
  @Field()
  id!: string;

  @Field(() => GraphQLRichText, { nullable: true })
  text?: RichtextJSONDocument;

  @Field(() => String, { nullable: true })
  title?: string;

  @Field(() => String, { nullable: true })
  lead?: string;
}
