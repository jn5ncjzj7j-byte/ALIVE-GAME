# ALIVE-GAME native builds

ALIVE-GAME keeps one React and Three.js game client and one shared online multiplayer server.

## Platforms

- iOS and Android use Capacitor.
- Windows, macOS, and Linux use Tauri 2.
- The existing browser version remains available.

## Configure the online server

Create a local `.env` file from `.env.example` and set `VITE_SERVER_URL` to the public HTTPS address of the deployed ALIVE-GAME server. The server must support HTTPS requests and secure WebSocket connections at the same origin:

- `/api/auth/status`
- `/api/auth/login`
- `/api/rooms`
- `/ws`

The native clients use this configured online server. They do not start a separate local multiplayer server. Never commit production credentials or private environment files.

## Build mobile apps

Install dependencies, configure `.env`, then run:

```sh
npm install
npm run build
npm run cap:android
npm run cap:ios
```

Open the generated `android` project in Android Studio or the generated `ios/App/App.xcworkspace` in Xcode to sign and publish release builds.

## Build desktop apps

Install the Rust toolchain and the platform prerequisites for Tauri 2. Configure `.env`, then run:

```sh
npm install
npm run tauri build
```

Tauri produces platform-native installers for the operating system where the build is run.

## Development

```sh
npm run dev:web
npm run tauri dev
```

The browser development server uses the current origin when `VITE_SERVER_URL` is unset. Native builds require `VITE_SERVER_URL` because their bundled app origin is not the online game server.
