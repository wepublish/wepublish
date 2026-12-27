import { IncomingMessage } from 'http';
import { BlockList, isIP } from 'net';

const cloudflare = new BlockList();
[
  '173.245.48.0/20',
  '103.21.244.0/22',
  '103.22.200.0/22',
  '103.31.4.0/22',
  '141.101.64.0/18',
  '108.162.192.0/18',
  '190.93.240.0/20',
  '188.114.96.0/20',
  '197.234.240.0/22',
  '198.41.128.0/17',
  '162.158.0.0/15',
  '104.16.0.0/13',
  '104.24.0.0/14',
  '172.64.0.0/13',
  '131.0.72.0/22',
].forEach(range => {
  const [address, prefix] = range.split('/');
  cloudflare.addSubnet(address, Number(prefix), 'ipv4');
});
[
  '2400:cb00::/32',
  '2606:4700::/32',
  '2803:f800::/32',
  '2405:b500::/32',
  '2405:8100::/32',
  '2a06:98c0::/29',
  '2c0f:f248::/32',
].forEach(range => {
  const [address, prefix] = range.split('/');
  cloudflare.addSubnet(address, Number(prefix), 'ipv6');
});

const plainAddress = (value: unknown) => {
  const address =
    typeof value === 'string' ? value.trim().replace(/^::ffff:/i, '') : '';

  return isIP(address) ? address : undefined;
};

const fromCloudflare = (address: string) =>
  cloudflare.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4');

export const clientAddress = (req: IncomingMessage) => {
  const hop =
    plainAddress(
      String(req.headers['x-forwarded-for'] ?? '')
        .split(',')
        .at(-1)
    ) ??
    plainAddress(req.socket.remoteAddress) ??
    '';
  const visitor = plainAddress(req.headers['cf-connecting-ip']);

  return visitor && hop && fromCloudflare(hop) ? visitor : hop;
};
