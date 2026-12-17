import { Field, InterfaceType, ObjectType } from '@nestjs/graphql';
import { BlockType } from './block-type.model';
import { BlockTiming } from './timing/block-timing.model';

@InterfaceType()
export abstract class BaseBlock<Type extends BlockType> {
  @Field(() => BlockType)
  type!: Type;

  @Field({ nullable: true })
  disabled?: boolean;

  @Field(() => BlockTiming, {
    nullable: true,
    description:
      'The window during which the block is displayed. Every part of it has to apply at once; without a window the block always shows.',
  })
  timing?: BlockTiming;

  @Field({
    nullable: true,
    description:
      'Id of the block style (BlockStyle.id from the blockStyles query); none means the default look. Use only a style made for this block type (listed in BlockStyle.blocks). This is not checked: the website picks the look by the style name and the block type and ignores BlockStyle.blocks.',
  })
  blockStyle?: string;

  @Field({
    nullable: true,
    description:
      "Name of the style in blockStyle, read from that style. Ignored on input: to set a style, give blockStyle the style's id.",
  })
  blockStyleName?: string;
}

@ObjectType()
export class UnknownBlock extends BaseBlock<any> {}
