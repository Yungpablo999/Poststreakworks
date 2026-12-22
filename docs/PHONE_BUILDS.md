# Getting changes onto phones

Merging to `main` and deploying updates the **web app only**. Phones change in one of two ways.

## 1. A quick update (minutes, no new install)

For changes to screens, words, colours and pictures:

```bash
npx eas-cli update --channel production --environment production --message "What changed"
```

People get it the second time they open the app: the first opening downloads it, the next one shows it.
Use `--channel preview --environment preview` for test builds.

## 2. A new build

Needed when the phone part changes: a new Expo or native package, `app.json` plugins or permissions, the
app icon or launch screen, or the widget's sizes. An update never reaches a build it doesn't fit
(`runtimeVersion` is a fingerprint of the phone part), so if an update doesn't arrive, make a build.

```bash
npx eas-cli build --profile production --platform ios
npx eas-cli submit --platform ios
```

Only builds made after `expo-updates` was added can receive quick updates.

## The iPhone widget

- `src/widget/moods.ts`: what it says, which ghost, when it changes. `StreakWidget.tsx`: how it looks.
  `sync.ios.ts`: hands it the creator's real streak whenever the app loads it.
- A widget can't check the backend. If a scheduled post goes out while the app is closed, the widget
  shows it the next time the app is opened.
- Changed a picture in `assets/widget`? Raise `PICTURES_VERSION` in `sync.ios.ts`.
- First build with the widget: EAS asks to create an App ID and profile for the widget
  (`com.poststreak.app.ExpoWidgetsTarget`) and the shared group `group.com.poststreak.app`. Say yes.
- Test on a real iPhone: add small, medium and Lock Screen; tap it; sign out; try a tinted home screen.
