import { BadRequestException } from '@nestjs/common';
import { Field, InputType, Int } from '@nestjs/graphql';
import { BlockContentInput, mapBlockUnionMap } from './block-content.model';

@InputType({
  description: 'One block of the new content: exactly one of the two.',
})
export class BlockPatchInput {
  @Field(() => Int, {
    nullable: true,
    description:
      'Takes over a stored block unchanged: its position from 0 in blocks(onlyDisplayed: false) of the base revision.',
  })
  keep?: number | null;

  @Field(() => BlockContentInput, {
    nullable: true,
    description: 'A new block with this content.',
  })
  content?: BlockContentInput | null;
}

export function applyBlockPatch(
  stored: unknown,
  patch: BlockPatchInput[]
): unknown[] {
  const blocks = Array.isArray(stored) ? stored : [];
  const kept = new Set<number>();

  return patch.map(({ keep, content }) => {
    if ((keep == null) === (content == null)) {
      throw new BadRequestException(
        'An entry of blockPatch takes exactly one of keep and content.'
      );
    }

    if (content != null) {
      return mapBlockUnionMap(content);
    }

    const position = keep as number;

    if (!(position in blocks)) {
      throw new BadRequestException(
        `blockPatch: there is no block ${position}, the revision has ${blocks.length}, counted from 0.`
      );
    }

    if (kept.has(position)) {
      throw new BadRequestException(
        `blockPatch: block ${position} is kept twice.`
      );
    }

    kept.add(position);

    return blocks[position];
  });
}
