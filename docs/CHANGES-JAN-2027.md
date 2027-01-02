# Changes asked for on 1 January 2027

`[ ]` to do, `[x]` done. **DB** = needs a database update, which is run only after a yes. All of them are one update: `20270101000100_hub_items_and_files`, run on 2 January 2027. Nothing here is live yet.

## Quick Entry
- [x] 1. System view: only Payment Entry and Food Entry (no Sleep Tracker). No notifications on this page.
- [x] 2. Settings › Quick Entry: "Memory categories" checkbox. On: typing a known reason fills its category. A reason used with two or more categories shows them as suggestions below.
- Bank accounts shown or hidden in Quick Entry: already there, leave as it is.

## Widgets (Settings › Widgets, new)
- [x] 3. Size of each widget with a live preview on a phone (1×1, 4×4…), and an animation of how it is used.
- [x] 4. Balances widget: which bank accounts show, and in what order.
- [x] 5. My Savings widget: how much is saved and how much is left, with its size and animation in the same place.

## Notifications (Settings › Notifications, new)
- [x] 6. Every kind in one place: notification on/off, pop-up on/off, sound on/off, which sound, time. Phone and computer.
- [x] 7. Sounds: 10 to 15 built in, or upload your own; uploads stay saved and can be deleted. **DB**
- [x] 8. Credit Portal: own monthly reminders ("every 16th, upload your statement") with date, time and text.

## Credit Portal
- [x] 9. Autopay says "12th of every month", with the dates of this year, not one date in 2026.
- [x] 10. Add EMI: name, months, interest %, GST, amount a month, start month. Interest and GST worked out, one row for each month with its date; opening the EMI lists EMI 1, EMI 2… **DB**

## Monthly Due
- [x] 11. Custom dates: "Current custom month". 4 Dec – 4 Jan moves on by itself to the next month when it ends.

## Debt Management
- [x] 12. Tighter page layout, less empty space.
- [x] 13. Phone: a transaction opens its page, not a pop-up.
- [x] 14. Reminder icon on each person: date and time, every month or once, full remaining or own amount, snooze, notification (same or other time, repeat), with or without sound. **DB**

## Shopping Cart
- [x] 15. The chosen filter stays after refresh and signing in again, until changed.
- [x] 16. Add item: upload pictures; product cards like a shopping site. **DB**
- [x] 17. On top: how much is bought and not bought.
- [x] 18. Product status (Planned, Ordered, Purchased…) edited in the row; purchase date and time beside it. **DB**
- [x] 19. Categories with sub categories (Looks: Face, Body, Hair, Dental), each viewed on its own. **DB**

## App
- [x] 20. Install App downloads the newest app file.

## My Savings
- [x] 21. An amount is added only when the goal is chosen, never otherwise.
- [x] 22. Goal reached: phone notification, and a pop-up that can be turned off.

## Milestones
- [x] 23. Folders in folders; a folder holds either folders or goals, never both. **DB**
- [x] 24. Goal types (item, trip, planning, appointment, bucket list, purchase…), finish-by date, steps as a checklist, mark as completed, when it was completed, notification. **DB**
- [x] 25. Challenges: "Add to milestone"; finishing the challenge completes it and notifies. **DB**

## Calories
- [ ] 26. A photo of the food works out the dish, quantity, calories and protein. Built; waits for a key of the paid picture-reading service (ANTHROPIC_API_KEY).

## Sleep
- [x] 27. Four buttons: Need to Sleep, I Can't Sleep (wipes the running start), Back to Sleep, I Woke Up; names can be edited.
- [x] 28. Short break in the night (rest room, water), then Back to Sleep.
- [x] 29. Quick Nap with a length; the phone rings, vibrates and shows the pop-up until stopped.
- [x] 30. Alarms: many, by day, own sounds; compares the ring with "I Woke Up" (on time, or half an hour late). **DB**
- [x] 31. Quick Entry, one page: "Alarm 5:30 tomorrow" note, Quick Nap or long sleep.

## Challenges
- [x] 32. Remove the Scroll Time tab.
- [x] 33. Remove the present My Habits and start fresh. Done 2 Jan 2027 after the yes: 5 habits marked deleted, copy in `backups/`.
- [x] 34. A challenge opens its own page; challenges inside challenges; a look for each kind (habits, mental health, physical health…). **DB**

## Break
- [x] 35. No 15 minute limit. After a time set in Settings: a notification or a pop-up (stop, or play on for how long).
- [x] 36. 100+ short games against brain rot, for phones, also sideways.

## Daily Planner, To-Do, Reminders, Schedule
- [x] 37. Planner: reminder and notification on adding; High always notifies and pops up; Medium and Low set in Settings.
- [x] 38. To-Do: unfinished at the end of the day asks to move it to another day; the next day a notification.
- [x] 39. Reminders: categories edited in Settings; custom repeat (which dates, which time).
- [x] 40. My Schedule: reminder a day before, time and pop-up set in Settings.

## Diary
- [x] 41. Calmer, realistic covers; 4 or 5 cover and page styles, chosen on adding or from the three dots.

## Dashboard
- [x] 42. Settings › Dashboard: what shows, order, chart type, colours, everything.

## Document Saver (new page)
- [x] 43. Categories with their own fields, hidden fields, pictures and files with preview and details below. **DB**, and locked storage for card numbers.

## Settings › Dropdowns (new)
- [x] 44. Choose a page, see all its dropdowns under section titles; add, edit, and drag by a handle to rearrange.

## Added 2 January 2027
- [x] Alarm has its own page (`/alarms`). Need to Sleep shows when the next alarm rings, or offers to set one.
- [x] AI Reading Lounge (`src/features/reading`, pages under `/reading`): library, page-by-page reading, companion, read aloud, vocabulary, journal, analytics, settings. No database change: rows in `hub_items` under `read-…` kinds. The companion is the free one until `ANTHROPIC_API_KEY` is set.
- [x] App 2.0: the phone's reading voices and voice typing.
- [x] Side navigator: an open and close button at the bottom too.
- [x] Break: every game opens in full screen, sideways on a phone for the 5 that run sideways, and every game has sound (one switch for all). App 2.1.
- [x] Bank SMS: more banks' wordings are understood.
