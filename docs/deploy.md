# Deploy: tripwire.openinstance.dev

The web app is a static site on Kasidech's VPS, next to Pencil First, deployed the same way: the VPS keeps a mirror
of this repo, a systemd timer runs `deploy/deploy.sh` every 2 minutes, and a push to `main` goes live if the image
builds (which includes the TypeScript check) and the container turns healthy. Nothing listens on a public port.

| | |
|---|---|
| Address | `https://tripwire.openinstance.dev` (demo board: `/?mock`) |
| Host | `5.45.97.103`, user `myuser`, files under `/opt/tripwire` |
| Container | `tripwire-web-1`: nginx serving the built React app, limit 64 MB (uses about 5 MB) |
| Network | joins `pencil_default` with the alias `tripwire-web`, so Pencil's Cloudflare Tunnel can reach it |
| Tunnel route | Cloudflare → Networking → Tunnels → `pencil` → route `tripwire.openinstance.dev` → `http://tripwire-web:80` |
| Repo | public, so the VPS mirror needs no deploy key |
| NETPIE keys | `/opt/tripwire/.env` (chmod 600), written by `set-netpie-keys.sh`; served to browsers as `/config.js` |

The route rides on the existing `pencil` tunnel, so no new tunnel token was needed. If the Pencil stack is ever
removed, create a tunnel for Tripwire instead and add a `cloudflared` service to `deploy/docker-compose.yml`
(the same way as Pencil's), with its token in `/opt/tripwire/.env`.

## Give the site its NETPIE keys

The NETPIE project `Tripwire` is on Liger's account. Liger sends the **`tripwire-web`** device's Client ID, Token and
Secret privately (not in git, not in a GitHub issue). Then, from any terminal:

```bash
ssh -t myuser@5.45.97.103 /opt/tripwire/bin/set-netpie-keys.sh
```

It asks for the three values (Token and Secret are not shown), offers to add more web devices (one per extra screen
that may be open at the same time, see [`web_app.md`](web_app.md) §2), saves them and restarts the site. Check with:
`docker logs tripwire-web-1 2>&1 | grep tripwire:` → `wrote config.js with 1 NETPIE device key(s)`.
Until keys are set the site shows **Not set up** and offers the demo board.

## Day to day

| I want to… | Do |
|---|---|
| Ship a change | Merge to `main`. Live within about 2 minutes if the build passes |
| See what is deployed | `cat /opt/tripwire/DEPLOYED`; a commit that failed is in `/opt/tripwire/FAILED` |
| Read deploy logs | `journalctl -u tripwire-deploy.service -n 50` |
| Roll back | `/opt/tripwire/bin/deploy.sh <older sha>` |
| Change or add NETPIE keys | `/opt/tripwire/bin/set-netpie-keys.sh` |
| Run it locally | `cd web/frontend && npm install && npm run dev` (demo board); real board: copy `public/config.example.js` to `public/config.js`, fill it in, `npm run dev:real` |

## How the VPS was set up (2026-12-06)

```bash
sudo mkdir -p /opt/tripwire && sudo chown myuser:myuser /opt/tripwire && chmod 700 /opt/tripwire
mkdir -p /opt/tripwire/{bin,releases}
git clone --mirror https://github.com/Liger2549/Tripwire_door.git /opt/tripwire/repo.git
touch /opt/tripwire/.env && chmod 600 /opt/tripwire/.env
git -C /opt/tripwire/repo.git show main:deploy/deploy.sh > /opt/tripwire/bin/deploy.sh && chmod +x /opt/tripwire/bin/deploy.sh
/opt/tripwire/bin/deploy.sh main
for u in service timer; do git -C /opt/tripwire/repo.git show main:deploy/tripwire-deploy.$u | sudo tee /etc/systemd/system/tripwire-deploy.$u >/dev/null; done
sudo systemctl daemon-reload && sudo systemctl enable --now tripwire-deploy.timer
```

Then in the Cloudflare dashboard: Networking → Tunnels → `pencil` → add a route (published application),
hostname `tripwire.openinstance.dev`, service `http://tripwire-web:80`. This also creates the DNS record.

## Files

| File | What |
|---|---|
| `deploy/Dockerfile` | Builds the app with Node 22 (`npm ci`, `tsc`, `vite build`), serves `dist/` with nginx 1.29 |
| `deploy/nginx.conf`, `deploy/security-headers.conf` | Caching (`/assets` forever, `index.html` and `config.js` never), CSP that only allows `wss://mqtt.netpie.io`, `/healthz` |
| `deploy/40-tripwire-config.sh` | Runs at container start: writes `/config.js` from `NETPIE_*` in `.env` |
| `deploy/docker-compose.yml` | The `web` service on the `pencil_default` network |
| `deploy/deploy.sh` | Fetch → build → up → wait healthy → roll back on failure |
| `deploy/set-netpie-keys.sh` | Asks for the keys and restarts the site |
| `deploy/tripwire-deploy.{service,timer}` | Runs `deploy.sh` every 2 minutes |
