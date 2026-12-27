import { Field, Int, ObjectType, registerEnumType } from '@nestjs/graphql';
import { PeriodicJobStepStatus } from '@prisma/client';

registerEnumType(PeriodicJobStepStatus, {
  name: 'PeriodicJobStepStatus',
  valuesMap: {
    ok: { description: 'Done.' },
    warning: { description: 'Done, but a part of it failed.' },
    error: { description: 'Failed.' },
    skipped: { description: 'Nothing to do, or not set up for this medium.' },
  },
});

@ObjectType({ description: 'One number a step of the night reports.' })
export class PeriodicJobStepCount {
  @Field()
  name!: string;

  @Field(() => Int)
  value!: number;
}

@ObjectType({
  description:
    "What one step of a night did: the job's own steps and the syncs after it.",
})
export class PeriodicJobStep {
  @Field()
  key!: string;

  @Field(() => PeriodicJobStepStatus)
  status!: PeriodicJobStepStatus;

  @Field(() => [PeriodicJobStepCount])
  counts!: PeriodicJobStepCount[];

  @Field({ nullable: true })
  error?: string;

  @Field()
  startedAt!: Date;

  @Field()
  finishedAt!: Date;
}

@ObjectType()
export class PeriodicJob {
  @Field()
  id!: string;

  @Field()
  createdAt!: Date;

  @Field()
  modifiedAt!: Date;

  @Field({
    description:
      'The day the run is for; a run that catches up can take place later.',
  })
  date!: Date;

  @Field({ description: 'Finished attempts, failed ones included.' })
  tries!: number;

  @Field({ nullable: true, description: 'Start of the last attempt.' })
  executionTime?: Date;

  @Field({ nullable: true, description: 'null: still running or failed.' })
  successfullyFinished?: Date;

  @Field({
    nullable: true,
    description:
      'End of the last failed attempt. Stays set after a later success.',
  })
  finishedWithError?: Date;

  @Field({
    nullable: true,
    description: 'Text of the last failure. Stays set after a later success.',
  })
  error?: string;
}
