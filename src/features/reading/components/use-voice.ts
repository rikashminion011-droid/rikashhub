"use client";

import { useSyncExternalStore } from "react";
import { canListen, canSpeak } from "../speech";

const never = () => () => undefined;
const no = () => false;
/** Whether this device can read aloud. Not known on the server, so it is no until the page is running. */
export const useCanSpeak = () => useSyncExternalStore(never, canSpeak, no);
export const useCanListen = () => useSyncExternalStore(never, canListen, no);
