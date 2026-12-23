# ScilabGraphs

Write Scilab code in the browser, run it on the real Scilab 2026.1.0 engine, and explore the graphs. It has a code editor, console, variables, plots, the manual and Xcos diagrams, works on phones, and can be installed as an app.

This web is developed by Abhishek Bagewadi.

ScilabGraphs is an independent project. It is not made, endorsed or supported by Scilab or Dassault Systèmes. The Scilab engine is not part of this repository: the build script downloads the official release.

## How it works

The browser app talks to a server, and the server starts one isolated container per user, with no network access, where the real Scilab runs. Code does not run in the browser, so a static host such as GitHub Pages cannot run this app.

## Run it on your own computer

You need Ubuntu 24.04 (on Windows, through WSL) with Docker, gVisor (`runsc`) and Node.js 24 or later. Run these as root from this folder:

```bash
bash deploy/sync.sh
bash deploy/build-engine.sh
bash /opt/scilab-web/app/deploy/build-app.sh
bash /opt/scilab-web/app/deploy/start.sh
```

Then open http://localhost:8470. For the manual pages, also run `bash /opt/scilab-web/app/deploy/build-help.sh`.

## Put it online

See [docs/DEPLOY.md](docs/DEPLOY.md).

## Tests

Run `npm test` in `/opt/scilab-web/app`. The current state and known gaps are in [docs/STATUS.md](docs/STATUS.md).
