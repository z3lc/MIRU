export type WireGuardStatus = {
  configured: boolean;
  enabled: boolean;
  connected: boolean;
  starting: boolean;
  message: string;
  proxyAddress: string | null;
  handshakeAgeSeconds: number | null;
};
