import { useEffect, useState } from "react";
/**
 * King Codes also ships as an Android app on Google Play (a wrapper around this website).
 * Google Play does not allow an app to point people to paying outside Google Play for app
 * features, so when the site is opened from the Play Store app we hide plan prices, bank details
 * and "pay / upgrade" steps. Plans already paid for still work, and the website is unchanged.
 *
 * Restaurant guests paying for food and drinks (table ordering) are payments for real-world goods,
 * which Google allows, so those stay.
 */
export const PLAY_PACKAGE = "com.promisevisuals.kingcodes";
const KEY = "kc-play-app";

export function isPlayApp(): boolean {
  if (typeof window === "undefined") return false;
  try {
    // The Android app opens the site with this referrer (and ?app=play on its start page);
    // remember it for this visit only, so the same site opened in Chrome is not affected.
    if (document.referrer.startsWith(`android-app://${PLAY_PACKAGE}`) || new URLSearchParams(location.search).get("app") === "play") {
      sessionStorage.setItem(KEY, "1");
    }
    return sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

/** Same as isPlayApp, but safe while the page is first drawn on the server (false until mounted). */
export function usePlayApp(): boolean {
  const [play, setPlay] = useState(false);
  useEffect(() => setPlay(isPlayApp()), []);
  return play;
}
