const PEER_COLORS = [
  '#b71c1c',
  '#ad1457',
  '#6a1b9a',
  '#283593',
  '#0d47a1',
  '#00695c',
  '#2e7d32',
  '#bf360c',
] as const;

export function peerColor(id: string): string {
  let hash = 0;

  for (let index = 0; index < id.length; index++) {
    hash = (Math.imul(hash, 31) + id.charCodeAt(index)) >>> 0;
  }

  return PEER_COLORS[hash % PEER_COLORS.length];
}
