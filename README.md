# Vocab

A personal English vocabulary: folders, decks, and cards with a word, a meaning, and examples. The same project runs as a website and can be built for Android and iOS.

Words stay in the browser on this device. A zip file moves the library to another computer or phone.

## Web

```bash
npm install
npm run dev
npm run build
npm run preview
```

`npm run build` writes the site to `dist`. That folder can be hosted anywhere static. On a phone, install the same site from the browser with Add to Home Screen.

## Android and iOS

[Capacitor](https://capacitorjs.com/) shows the same `dist` build inside a native app. Android Studio is needed for Android, and Xcode for iOS.

```bash
npx cap add android
npx cap add ios
npm run cap:android
npm run cap:ios
```

`npm run cap:sync` rebuilds the site and copies it into the Android and iOS projects that were already added.
