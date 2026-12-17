import {
  ArgsType,
  Field,
  Float,
  InputType,
  Int,
  ObjectType,
  OmitType,
  PartialType,
  PickType,
  registerEnumType,
} from '@nestjs/graphql';
import { HasOptionalPeerLc } from '@wepublish/peering/api';
import {
  CURSOR_ID_DESCRIPTION,
  PaginatedType,
  SortOrder,
  TAKE_DESCRIPTION,
} from '@wepublish/utils/api';
import { FileUpload, GraphQLUpload } from 'graphql-upload';

export enum ImageSort {
  CreatedAt = 'CreatedAt',
  ModifiedAt = 'ModifiedAt',
}

registerEnumType(SortOrder, {
  name: 'SortOrder',
});

registerEnumType(ImageSort, {
  name: 'ImageSort',
});

@ObjectType({
  implements: () => [HasOptionalPeerLc],
})
export class Image extends HasOptionalPeerLc {
  @Field()
  id!: string;
  @Field()
  createdAt!: Date;
  @Field()
  modifiedAt!: Date;

  @Field(() => String, { nullable: true })
  filename?: string;
  @Field(() => String, { nullable: true })
  title?: string;
  @Field({
    nullable: true,
    description:
      'Also the alternative text for screen readers; if empty, title is used.',
  })
  description?: string;
  @Field(() => String, { nullable: true })
  link?: string;
  @Field(() => String, {
    nullable: true,
    description: 'Credit, for example the photographer; shown with the image.',
  })
  source?: string;
  @Field(() => String, { nullable: true })
  license?: string;
  @Field(type => Float, {
    defaultValue: 0.5,
    description:
      '0 is the left edge, 1 the right. A cropped image keeps this point in view.',
  })
  focalPointX!: number;
  @Field(type => Float, {
    defaultValue: 0.5,
    description:
      '0 is the top edge, 1 the bottom. A cropped image keeps this point in view.',
  })
  focalPointY!: number;

  @Field(type => Int, { description: 'In bytes.' })
  fileSize!: number;
  @Field()
  extension!: string;
  @Field()
  mimeType!: string;
  @Field()
  format!: string;
  @Field(type => Int)
  width!: number;
  @Field(type => Int)
  height!: number;
  @Field(type => [String], { description: 'Free words, not the ids of Tag.' })
  tags!: string[];

  @Field(() => String)
  url!: string;

  @Field(() => String, { nullable: true })
  transformURL?: string;
}

@ObjectType()
export class PaginatedImages extends PaginatedType(Image) {}

@InputType()
export class ImageFilter {
  @Field({
    nullable: true,
    description: 'Part of the title or of the file name, case-insensitive.',
  })
  title?: string;

  @Field({
    nullable: true,
    description:
      'Words; each has to be in the title, the file name, the description or the source, case-insensitive, or be a whole tag, as written, in lower case, capitalized or in capitals. Only the first 10 words count.',
  })
  text?: string;

  @Field(() => [String], {
    nullable: true,
    description:
      'Exact words, case-sensitive, not the ids of Tag; matches images with any of them.',
  })
  tags?: string[];
}

@ArgsType()
export class ImageListArgs {
  @Field(type => ImageFilter, { nullable: true })
  filter?: ImageFilter;

  @Field(type => ImageSort, {
    nullable: true,
    defaultValue: ImageSort.ModifiedAt,
  })
  sort?: ImageSort;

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

@ObjectType()
export class PeerImage extends OmitType(
  Image,
  ['transformURL'] as const,
  ObjectType
) {
  @Field({ nullable: true })
  xxl?: string;
  @Field({ nullable: true })
  xl?: string;
  @Field({ nullable: true })
  l?: string;
  @Field({ nullable: true })
  m?: string;
  @Field({ nullable: true })
  s?: string;
  @Field({ nullable: true })
  xs?: string;
  @Field({ nullable: true })
  xxs?: string;

  @Field({ nullable: true })
  xxlSquare?: string;
  @Field({ nullable: true })
  xlSquare?: string;
  @Field({ nullable: true })
  lSquare?: string;
  @Field({ nullable: true })
  mSquare?: string;
  @Field({ nullable: true })
  sSquare?: string;
  @Field({ nullable: true })
  xsSquare?: string;
  @Field({ nullable: true })
  xxsSquare?: string;
}

@ArgsType()
export class UploadImageInput extends PickType(
  Image,
  [
    'filename',
    'title',
    'description',
    'tags',
    'link',
    'source',
    'license',
    'focalPointX',
    'focalPointY',
  ] as const,
  ArgsType
) {
  @Field(() => GraphQLUpload)
  file!: Promise<FileUpload>;
}

@ArgsType()
export class UploadImageFromUrlInput extends OmitType(
  UploadImageInput,
  ['file', 'filename', 'tags'] as const,
  ArgsType
) {
  @Field({
    description:
      'A public https link to the image file itself: JPEG, PNG, WebP, GIF or AVIF, at most 20 MB.',
  })
  url!: string;

  @Field(() => [String], {
    defaultValue: [],
    description: 'Free words, not the ids of Tag.',
  })
  tags!: string[];
}

@ArgsType()
export class UpdateImageInput extends PartialType(
  OmitType(UploadImageInput, ['file'] as const),
  { decorator: ArgsType, omitDefaultValues: true }
) {
  @Field()
  id!: string;
}
