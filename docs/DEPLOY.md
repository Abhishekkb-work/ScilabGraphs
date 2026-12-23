# Putting ScilabGraphs online

The app needs one Linux server, because the real Scilab engine runs there. GitHub Pages cannot run it.

## What the server needs

- Ubuntu 24.04 on an Intel or AMD (x64) processor. Arm servers do not work.
- 8 GB of memory for about 3 people running code at once (2 GB each at most). 4 GB is enough for 1.
- A 64 GB disk, and ports 22, 80 and 443 open.
- An address that points to it. Azure gives one free.

## Azure, step by step

1. Sign up at https://azure.microsoft.com/free/students with your college email.
2. In https://portal.azure.com choose **Virtual machines**, then **Create**. Set:
   - Image: **Ubuntu Server 24.04 LTS, x64**
   - Size: **B2as_v2** or **B2ms** (2 processors, 8 GB). If neither is offered, try another region. Student accounts only allow a few regions.
   - Authentication: **SSH public key**, user name `azureuser`. Azure downloads a `.pem` key file. Keep it private.
   - Inbound ports: **SSH (22), HTTP (80), HTTPS (443)**
   - Disks: **64 GB**
3. When it is ready, open the server's page, select **DNS name: Not configured**, type a name and save. The address looks like `yourname.centralindia.cloudapp.azure.com`.
4. Connect from PowerShell: `ssh -i path\to\key.pem azureuser@ADDRESS`
5. On the server, run these with your own address:

```bash
sudo git clone https://github.com/Abhishekkb-work/ScilabGraphs /opt/scilabgraphs-src
sudo bash /opt/scilabgraphs-src/deploy/setup-server.sh ADDRESS
```

The script installs Docker, gVisor, Node.js and Caddy (which gets the https certificate), downloads and checks Scilab, builds
everything, and starts the site. It can be run again safely.

**Saving credit:** pressing **Stop** in the Azure portal stops the charge for the server itself, but not the smaller charges for
its disk and address. The site is offline while it is stopped.

## Everyday controls

`sudo scilabgraphs` lists them all.

| Command | What it does |
|---|---|
| `sudo scilabgraphs signup open` / `closed` | Lets new people create accounts, or stops it. Closed at first |
| `sudo scilabgraphs status` | Shows whether it runs and how many sessions are open |
| `sudo scilabgraphs stop` / `start` | Ends every session and takes the site down, or brings it back |
| `sudo scilabgraphs backup` | Makes a backup now. One is made daily and kept for 7 days in `/opt/scilab-web/backups` |
| `sudo scilabgraphs update` | Installs the newest version from GitHub |

Backups are on the same server. Copy them elsewhere now and then, because losing the server would lose them too.

## How it is protected

Each person's code runs in its own gVisor container with no network, a read-only engine, 1 processor, 2 GB of memory, 256 processes
and 200 MB of storage. Setup stops if gVisor is not in use. The web server runs without administrator rights and is reachable only
through Caddy. Settings are in `/etc/scilabgraphs.env`.

## Before opening it to everyone

- An outside security review, or a decision to launch without one.
- A check of Scilab's licence terms, including the manual pages that the site shows.
- Read `web/public/privacy.html` and `terms.html` and change what does not fit. They are plain drafts, not legal advice.
- There is no password reset, no email and no outage alert yet.
