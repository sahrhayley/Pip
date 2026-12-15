# Changelog

All notable changes to Pip. Newest first.
Versions up to 0.4.0 were labeled after the fact, using the commit history.

## [Unreleased]

### Hosting
- The hosted copy does not accept new family sign-ups
- Vercel setup (`api/index.mjs`, `vercel.json`): leaves out unused voice files, reads real visitor addresses for login limits, runs on Node 22

### Children's Chores page
- Finished chores are in a Done list at the very bottom, under Extra Stars, closed until tapped

### Sign-in screen
- The faint sparkle on the purple banner is now the outline of the Pip star, on every screen that has it
- No Read aloud button on parent sign-in; on child sign-in it sits to the right of Picture login

### Removed
- Unused Supabase file and package

### Added
- Shared tablet (Profile → Account, saved on that device only): kids sign in from a "Who's playing?" face screen, have an "All done" button, and are signed out after 30 seconds of no touching plus a 15 second "Still there?". The face screen fills the tablet and shows each child's saved stars
- Repeatable bonus chores: a parent sets 1 to 5 times per day on a manual bonus, dots on the card fill in, and each claim is approved on its own (needs `database/016_repeatable_bonuses.sql`)
- A second parent: add or remove parent accounts under Profile → Account
- Saving for: on a child's Home screen, they pick one reward and its picture colors in as they earn (needs `database/017_saving_for.sql`)
- Bonus chores at the bottom of the Chores page, with an Extra Stars button near the top that jumps to them for children
- Beat the Song: on the back of a child's chore or extra-task card, pick a 1, 2 or 5 minute song, then finish before the rainbow ring runs out

### Changed
- The "Saving for" title matches "My rewards", and on iPad the reward name and stars sit on one bigger line, with the count in a yellow pill on all screens
- The Saving for count shows one star, after the total (0/10)
- On the parent Manage page, the family member tabs sit above "Manage chores" and its buttons, and the "Every day" heading is gone
- The Add chore form keeps the Reward label on one line, and its date boxes match the other boxes
- The Rewards page lists rewards from fewest to most stars, on parent and child profiles
- Bonus chores are no longer on the child or parent Home screens
- On phones, parent chore and reward cards are now the same height and front style as the child's, with a bigger name on reward backs
- On phones, less empty space on the parent Chores and Profile pages
- On phones, smaller child cards on the parent Home screen
- Removed children no longer show up in Balance history
- Tighter child and parent Home screens on phones
- The child Rewards page heading now matches the chore headings
- On phones, a slimmer Today's progress card on the child Chores page, with less space around the Extra Stars button
- On phones, a child's chore and bonus cards are now the same height as reward cards
- Bigger prize icons on the rewards bars; tapping one says the reward's name
- Bigger cost and "to go" amounts on the back of reward cards
- Smaller "Today's progress" text on phones so it stays on one line

## [0.4.0] - 2026-12-08

### Added
- Custom Pip icons in the navigation, cards, stars and chore/reward picker
- Pip Pillow logo, colored to match the active theme
- Reward bar on the child Home screen, with numbers, tap animation and sound
- Manage chores view for parents: scheduled and past chores, filter and sort, quick add, save for later, delete
- Four chore-complete sounds, picked by a parent
- Child nicknames (parents still see the name they set)
- Switching into child accounts from Account settings, and the child dashboard preview picker is back
- Sound and animation when tapping the Today and Balance tiles
- Server errors now log which request failed and why

### Changed
- Redesigned Today and Balance cards for phone, iPad and web
- Redesigned chore cards, with bigger titles
- Today's progress moved to the top of the child Chores tab
- Collapsible child sound settings and a two-step password popup
- Theme-colored 3D buttons, nameplates and parent child cards
- Bottom navigation stays anchored on mobile, with a matching Profile button
- App icon shrunk from 1.3 MB to 231 KB
- Source code reformatted for readability

### Fixed
- Unreadable volume text and dropdowns in child settings
- Dumpling sound controls running off mobile screens
- Long-pressing no longer selects text

### Removed
- Unused fonts (Delius and the two Pip fonts remain)
- Child selector panels on parent Home, Chores and Rewards
- Extra labels, badges and decorations (RIP, yellow spark lines)

### Database
- Migrations `013` (hide past chores), `014` (child nickname), `015` (completion sound)

## [0.3.0] - 2026-12-06

### Added
- 3D styling: raised cards, tiles and nameplates with soft shadows
- Chore card jiggle and scroll motion
- Delius as the default font, with fonts stored locally

### Changed
- Parent chores page: bigger child names, no background boxes
- Voice requires local Kokoro model files (no cloud loading)

## [0.2.0] - 2026-12-03

### Added
- Parent and child accounts backed by Neon, with picture passwords and password recovery
- Individual, shared and family chores, with approvals, undo and editing
- Rewards (one-time and repeatable), bonus opportunities, balances and history
- Read-aloud with a local Kokoro voice
- Sounds, confetti, card flips and animations
- Profile settings, themes and the app icon
- Dumpling game with click counter and selectable sounds

## [0.1.0] - 2026-12-01

The bare bones first look. Preserved on the `autopsy/v0.1.0` branch.

### Added
- React and Vite project with basic navigation
- Dashboard preview with responsive task cards
