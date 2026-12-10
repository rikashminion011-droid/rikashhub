/**
 * Whether a new account is filled with sample choices (banks such as GPay and HDFC, people, credit portals, shopping
 * platforms). Off in the app: every new user starts empty and adds their own. The tests turn it on, because many of them
 * are written against those sample choices.
 */
let sample = false;

export function setSampleStarterData(on: boolean) {
  sample = on;
}

export const sampleStarterData = () => sample;
