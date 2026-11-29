# ALIVE-GAME native builds

ALIVE-GAME keeps one React and Three.js game client and one shared online multiplayer server.

## Platforms

- iOS and Android use Capacitor.
- Windows, macOS, and Linux use Tauri 2.
- The existing browser version remains available.

## Online server

The repository includes a Render deployment blueprint and Dockerfile. Deploy the repository to Render using the blueprint in `render.yaml`. The service is configured for Singapore, uses HTTPS, keeps account data on a persistent disk, and generates a private session secret.

The default native server address is `https://alive-game-server.onrender.com`. If Render assigns a different service address, set `VITE_SERVER_URL` to that address when building the native apps. The app and server must share this endpoint for account login, room discovery, and secure WebSocket multiplayer.

The server exposes:

- `/api/auth/status`
- `/api/auth/login`
- `/api/rooms`
- `/ws`

The native clients connect to the same online server. They do not start separate multiplayer servers. Never commit production credentials or private environment files.

## Build mobile apps

Install dependencies, configure `VITE_SERVER_URL` if the default server address differs, then run:

```sh
npm install
npm run build
npm run cap:android
npm run cap:ios
```

Open the generated `android` project in Android Studio or the generated `ios/App/App.xcworkspace` in Xcode to sign and publish release builds.

## Build desktop apps

Install the Rust toolchain and the platform prerequisites for Tauri 2. Configure `VITE_SERVER_URL` if the default server address differs, then run:

```sh
npm install
npm run tauri -- icon src-tauri/icons/icon.svg
npm run tauri build
```

Tauri produces platform-native installers for the operating system where the build is run.

## Development

```sh
npm run dev
npm run tauri dev
```

The browser development server uses the current origin when `VITE_SERVER_URL` is unset. Native builds use the configured online game server address.
