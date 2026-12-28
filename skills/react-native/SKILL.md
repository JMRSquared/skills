---
name: react-native
description: House rules for Expo and React Native apps, including NativeWind styling and Skia graphics. Covers Expo Router, welcome screens, lists, images, className wiring, design tokens, canvases, shaders and EAS safety. Use when a file imports react-native, expo-*, nativewind or @shopify/react-native-skia, sits in an Expo app/ folder or configures NativeWind.
version: 2.1.0
---

# React Native

`code-quality` applies: domain folders, `Props` at the bottom, early returns. This skill adds what is specific to mobile.

## Screens and routes

- A file in `app/` renders one component from `~/domain/<name>` and may read `useLocalSearchParams<{ id: string }>()`. It holds no other logic or styling. Expo Router needs a default export there and nowhere else.
- Navigate with `expo-router`, not `@react-navigation/native`. Turn on `experiments.typedRoutes`.
- Take safe areas from `react-native-safe-area-context`. Never hardcode padding for the notch. A screen with a text input stays usable above the keyboard on both platforms.
- Use `Pressable` for touch and `expo-image` for pictures. Keep an older component only where a screen already uses it.
- Icons, images and fonts live in `src/assets/<kind>/`, each with an `index.ts`.
- Use `Platform.select` for a small difference and `.ios.tsx` with `.android.tsx` for a large one.

## Welcome screens

For an app people can install before they have an account.

- Show at most three screens before the sign-in. Each makes one promise in a few words above the part of the app that keeps it, drawn with the app's own components and sample data. Do not use stock art or a list of features.
- Always offer a sample to try. It needs no account, sends nothing to the server, says on screen that it is made up and lets the person finish one real task. End it with the way to start for real.
- Put "Skip" on every screen. Show the tour once per phone, and never to someone whose session ended: they go to the sign-in, which tells them why.
- Ask for location, notifications or photos when the feature that needs them opens, not here.
- Test that the tour shows only once, that the sample can be finished and that it makes no request.

## Lists

- Use `FlashList` when the project has it, otherwise `FlatList`.
- The key is the item's id, never the index. `renderItem` is a stable function, never an inline arrow.
- Above about 50 items in a `FlatList`, set `initialNumToRender`, `maxToRenderPerBatch` and `windowSize`.

## Styling with NativeWind

- Use `className` for everything static. `style` is only for animated or computed values. No `StyleSheet.create` in new components.
- Colours are semantic tokens (`bg-background`, `text-muted-foreground`), never hex values or raw palette names in a screen.
- Use `ios:`, `android:` and `dark:` for differences. `dark:` needs `userInterfaceStyle: "automatic"` in the app config.
- A third-party component ignores `className` until it is registered. Put every `cssInterop` call in `lib/nativewind-interop.ts`.

When `className` does nothing, one of these is missing (NativeWind 4, so check the installed version's docs first): `withNativeWind(config, { input: './global.css' })` in `metro.config.js`, `nativewind/babel` in the Babel presets, the `nativewind/preset` and every source folder in `tailwind.config.js` `content`, or the single import of `global.css` in the root layout. `nativewind-env.d.ts` in git makes it typecheck.

## Skia

- One `<Canvas>` per visual surface, with a real size. An unsized canvas draws nothing. Share transforms with `<Group>`.
- Animate with Reanimated shared and derived values. `useValue`, `useTiming` and `useSpring` from Skia are gone.
- Compile a shader (`Skia.RuntimeEffect.Make`) once at module scope. Memoise paths and paints.
- Create nothing inside a per-frame callback: no path, no colour and no new array.
- `useImage` returns `null` until it loads. Handle that before you draw.
- Use Gesture Handler for touch, not `PanResponder`.

## Builds

- Use `app.config.ts`. Anything in `extra` or an `EXPO_PUBLIC_` variable ships inside the app and can be read, so it is no place for a secret.
- `eas build`, `eas submit` and `eas update` reach testers or users. Run them only when the user asked in this message.
