/**
 * Address ranges whose hits are machines (§6.7, rules 4 and 7). Each entry
 * names its source and the date it was checked; keep both current when an
 * entry changes.
 *
 * - `apple`: Apple's network (AS714). Only an open from here with Apple's
 *   minimal user agent counts as Mail Privacy Protection: readers on Apple's
 *   own network exist too.
 * - `scanner`: link checkers of mail security products (Microsoft Defender
 *   Safe Links, Proofpoint, Mimecast, Barracuda). None is listed yet: their
 *   vendors publish no dedicated ranges, and the calibration week of M3 is
 *   meant to find the ones our readers' scanners use. Until then rules 1, 2,
 *   5 and 6 catch them by behaviour.
 */
export interface MachineRange {
  cidr: string;
  owner: string;
  kind: 'apple' | 'scanner';
  source: string;
}

export const MACHINE_RANGES: MachineRange[] = [
  {
    cidr: '17.0.0.0/8',
    owner: 'Apple',
    kind: 'apple',
    source: 'ARIN: NET-17-0-0-0-1 (Apple Inc.), checked 2026-12-15',
  },
];
