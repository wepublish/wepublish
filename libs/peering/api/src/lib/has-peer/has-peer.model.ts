import { Field, InterfaceType } from '@nestjs/graphql';
import { Peer } from '../peer.model';

@InterfaceType()
export abstract class HasOptionalPeer {
  @Field({ nullable: true })
  peerID?: string;

  @Field(() => Peer, { nullable: true })
  peer?: Peer;
}

@InterfaceType()
export abstract class HasPeer {
  @Field()
  peerID!: string;

  @Field(() => Peer)
  peer!: Peer;
}

// New Style

@InterfaceType()
export abstract class HasPeerLc {
  @Field()
  peerId!: string;

  @Field(() => Peer)
  peer!: Peer;
}

@InterfaceType()
export abstract class HasOptionalPeerLc {
  @Field({
    nullable: true,
    description: 'The peer it comes from; null for own content.',
  })
  peerId?: string;

  @Field(() => Peer, { nullable: true })
  peer?: Peer;
}
