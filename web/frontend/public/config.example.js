// Copy to public/config.js (ignored by git) to run `npm run dev:real` against the real board.
// On the server this file is made from /opt/tripwire/.env instead (docs/deploy.md).
// Keys: netpie.io -> project Tripwire -> Devices -> tripwire-web (must be in the same group as tripwire-esp32).
// Add more devices (tripwire-web2, ...) so several screens can be open at once: NETPIE allows one connection per key.
window.TRIPWIRE_CONFIG = {
  url: 'wss://mqtt.netpie.io:443/mqtt',
  devices: [
    { clientId: 'CLIENT_ID', token: 'TOKEN', secret: 'SECRET' },
  ],
};
