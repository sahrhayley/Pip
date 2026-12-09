# Pip

Family chore and reward app. React, Vite, TypeScript and a same-origin Express API using Neon PostgreSQL. Work on **dev only**.

## Start locally
Node.js 22.12+ is required. Run `npm install` after pulling this update. Copy .env.example to .env.local and set DATABASE_URL to the connection string for the **pip** database on Neon's **dev** branch. Never use VITE_ variables for credentials, paste secrets into chat, or commit .env.local. The API requires a database role authorized for the Pip tables (RLS is enabled, so the owner role works for local development; use a dedicated tightly scoped server role for deployment).

Run `npm run dev -- --host 0.0.0.0` for local/LAN development. Vite serves the UI and API together. Use HTTPS for real accounts and picture passwords; HTTP LAN preview is for testing with non-sensitive accounts. The UI will show a connection error if the database is not configured.

For a production deployment, use a Node.js host, run `npm install`, `npm run build`, and `npm start` with DATABASE_URL, APP_ORIGIN set to the public HTTPS origin, and PORT if required. Do not deploy as static files only. Production uses Secure, HttpOnly, SameSite=Strict cookies. Place the server behind an HTTPS reverse proxy. Set the environment variables in the host's secret settings.

## Database
`database/001_initial_schema.sql` is the original relational schema. `database/002_auth_and_media.sql` adds credentials, sessions, login throttling and media/theme fields. Do not rerun 001 on an existing database. 002 is additive and has been applied to Pip dev.

## Accounts
Create a parent account and family. Add children from the parent dashboard and choose three pictures in order twice. Existing six-picture passwords remain valid through the older-password option. The optional remember-login-code setting saves only the identifier on the device, not the picture password. Child login has stricter per-account attempt limits. Their generated login code is displayed in Profile when the child is selected. Children use that code and the picture sequence to sign in on another device. Parent can reset the sequence, which revokes the child's existing sessions. Sessions expire after 30 days. Sign out before changing roles on a shared device.

## Parent password recovery
The login screen includes Forgot password. Recovery uses Resend transactional email. Configure server-only `RESEND_API_KEY`, `RESET_EMAIL_FROM` (an authorized sender), and `PASSWORD_RESET_ORIGIN` (the public HTTPS origin, or http://localhost:5173 for a local-only test). The app will not send reset email until these values are configured. Do not publish credentials. Links expire in 30 minutes, are single-use, and invalidate existing parent sessions and other reset links when redeemed. `database/003_password_recovery.sql` adds the token table and must be applied before enabling recovery. No child data is changed.

## Implemented
Separate authenticated parent/child dashboards, profile emoji/name, eight saved themes, chores with recurrence, parent archive controls, goal/prize requests, approvals and refunds, reward ledger, balance adjustments, custom currencies, family/child authorization, and five-second dashboard polling plus refresh on focus. Local preview sample data is not imported automatically; there is no safe way to treat old client-local earned points as trusted server data.

## Remaining
Production hosting/HTTPS, live application integration tests, email verification, additional parent invitations, games and squishy inventory UI, offline/PWA support. The existing games and inventory schema is preserved. Image uploads and image serving are disabled; historical image rows are retained until an explicitly approved cleanup. No external storage account is required for this initial implementation; monitor Neon storage usage.

## Checks
`npm run check:server` checks Node syntax. `npm run build` checks TypeScript and bundles the UI. Verify parent/child logins, permissions, duplicate completion prevention, approvals, redemption/refund, upload rejection and cross-device synchronization against a test family before using real accounts.

## Child self-setup and parent reveal
Apply database/004_child_setup.sql. Set the server-only PIP_CHILD_PICTURE_KEY to a randomly generated 32-byte hex key. Keep the same key backed up securely across restarts and deployment. A parent creates a child without choosing pictures, selects the child in Profile, generates a one-time setup code, and enters it on the child's device (Child → Set up my account). The child chooses three pictures twice and is signed in. The setup code expires in 24 hours and is invalidated on use or replacement. The parent can reveal the child's saved sequence after confirming their own password; encrypted sequences are never returned in dashboard data. Old hashed-only passwords cannot be revealed until reset or set again. Without the encryption key, existing sign-ins continue to work but new self-setup and reveal are unavailable. Parent passwords are still hashed and never recoverable.

## Family chore library
Apply `database/005_family_chores.sql` before running this version. Parents can create chores without children and assign them to all present/future children by default or to selected existing children. Each child has a separate assignment and completion history. The parent Chores page lists family chore templates; removing an item there archives it for all assignees while preserving rewards and history. Existing individual assignments remain unchanged. All-child chores use the family default currency; selected children must share a currency, and mixed-currency groups require separate chores.

## Emoji-only visuals and speech
Pip uses an expanded categorized emoji catalog plus optional custom symbols. Existing pictures are no longer displayed; uploads are rejected server-side. No image data is deleted by this change. Read-aloud uses the browser/device Speech Synthesis API with a slower speech rate. Individual chore/reward cards, balance, progress, login instructions and page summaries have playback controls. Secrets (passwords and setup codes) are never included in spoken text. Browser/OS voices must be available; no audio files are saved by Pip.

## Voice settings
Apply `database/006_voice_settings.sql`. Profile voice preferences store only a browser voice identifier, rate and pitch. Parents may configure their own voice and each child's voice. Automatic mode prefers English (US) and natural/enhanced/premium voices when available. If a chosen voice is missing on another device, Pip falls back automatically; preview on the child's own tablet for an accurate sample. The browser/OS determines actual voice quality, availability and whether synthesis occurs locally or via its voice provider. Pip stores no audio files.

## Unassigned shared chores
Apply `database/007_shared_chores.sql`. Add Chore supports individual assignments to all or selected children and an Unassigned option. Unassigned chores are visible to all eligible children, but one pending or approved completion blocks other children for that occurrence. Only the child who completes it earns the reward. Rejection reopens the chore. A database trigger and partial unique index enforce one active completion even across concurrent requests. Existing chores remain individual. Shared schedules follow family timezone and recur normally; mixed-currency groups must use separate chores. Archive shared chores from the family library.

## Undo chore completion
Apply `database/008_chore_undo.sql`. Parents can undo any completion in their family for the current scheduled day; children can undo only their own. Pending submissions reopen without a reward adjustment. Approved completions are reversed with a linked ledger adjustment, preserving original transactions and audit history. Re-completion earns the reward once again; balance, lifetime and today's earnings include reversals and recredits. Undo cannot make the child's balance negative. Shared chores reopen for all eligible children.

## Rewards for selected children
The Rewards screen replaces the former Goals label. Parents can choose one or several existing children using checkboxes; the currently selected child is checked initially. Each selected child receives a separate prize and goal with independent balances, approval and redemption history. Multi-child rewards require a common currency. Existing goal records and API names remain compatible; no migration is required.

## Chore completion sound
Successful chore submissions play Whimble's original synthesized Warm rise melody at 100% volume (Whimble's default is 60%). The Web Audio context is prepared on the button press, and playback happens only after server success. No audio files or database storage are required. Device volume, silent mode and browser audio permissions may affect playback.

## Button click sound
Every enabled button, including navigation, emoji selectors, chore cards and modal actions, uses the supplied `506054__mellau__button-click-1.wav` by mellau. Checkboxes, radio buttons, dropdowns and links also play it on activation. The bundled MP3 is trimmed to the audible click plus a short tail (0.20 seconds) to keep playback lightweight. A small reusable audio pool supports quick successive taps. No database storage or external audio service is needed. Device audio permissions and volume still apply. Completion chimes remain separate.

## Button sound volume
Apply `database/009_button_volume.sql`. Each profile has a saved button volume (default 50%, 0% mute), editable in Profile or by a parent managing a child. The setting synchronizes across devices; Web Audio gain controls the bundled click after decoding. Browser audio permissions and system volume still apply. The same slider also sets chore celebration volume (on a gentler curve, so 50% is still clear). Voice volume is independent.

Button volume uses a cubic loudness taper with 1% slider increments, and Web Audio gain for every click (including the test button). This avoids mobile browsers that ignore HTML audio volume. If Web Audio is unsupported or blocked, the click stays silent instead of playing at uncontrolled volume.

## Animated action buttons
The primary submit, add, save, request and completion actions use a native React button component adapted from the supplied Uiverse.io design by marcelodolza. Layered depth, theme-tinted gradients, staggered lettering, hover outline, arrow movement and press splash retain the original inspiration; the fixed size and tilt are replaced with responsive sizing for Pip. Real action labels do not change meaning on focus. Reduced-motion settings, keyboard focus, disabled states, form submission, click sounds and existing callbacks remain intact. Compact controls and navigation retain their existing design.

## Family approvals
Parent dashboards include family-scoped pending chore completions and pending/approved reward requests, independent of the currently managed child. The Approvals panel defaults to All children and has a separate child filter, counts, child labels, and correct per-request currency. Requests awaiting delivery remain visible; the family queue is not limited by the selected child's 50-entry reward history. Existing parent-only review permissions are unchanged. No database migration is required.

## Unified clickable-control animation
All native interactive controls share a raised/pressed response and the original Uiverse outline trace and splash on activation. A fixed, pointer-transparent overlay survives navigation, modals and disabled states; the original rounded path is sized to the actual control. Primary actions retain their animated lettering, arrow and gradient, while compact controls preserve their shape and labels. Chore colors remain individual; approval colors remain green/red. Reduced-motion preferences disable animation. No database changes are needed.

Chore cards on Home and Chores expand in place to show the existing completion, approval, reward and undo controls. Tap the header again (or press Escape) to collapse; only one card is expanded at once. The child's task color, click effects, read-aloud control and completion celebration remain unchanged. Add/edit forms still use their existing dialogs.

The Chores page defaults to All children, with assignments grouped by child and an independent filter. The family dashboard returns active assignments across the parent's family; child dashboards remain restricted to their own assignments. Completion, archive and currency formatting use the card's actual assigned child, not the globally selected child. No migration required.

## Chore card flip
Chore cards now use a horizontal 180-degree click-triggered 3D flip adapted from the uploaded AOS 2.3.2 flip-left CSS (see `licenses/aos.txt`). No AOS JavaScript or scroll observer is needed. The front determines the card size; its back is positioned within that exact rectangle. Compact completion/approval/undo controls, tap anywhere on the back (except action buttons), Escape, reduced motion, individual colors and existing celebration behavior are preserved. Only one card can be turned at a time. Back information can scroll internally on unusually small cards.

Parent Home now defaults to All children, displays separate per-child balances, daily and lifetime earnings, and shows each child's assigned chores with inline flip controls. Home and Chores support independent child filters; account-specific settings still use the individual child selector. Family balance summaries are returned only for authenticated parents of that family. No database migration needed.

Tap a chore card a second time to flip it forward; the dedicated return button is removed. Completion and undo buttons retain their independent actions and accessibility. The back face itself is a keyboard-operable native button, with the existing click sound and trace effect.

## Profile settings tabs
Profile has Display (name, emoji, theme), Sound (click volume and voice), Children (child profiles and login/password setup), Rewards (approval rules, currency and balance adjustments), and Account (security and sign out). Children and Rewards administration are parent-only. Parent child selection appears inside the relevant settings section instead of above the entire profile. The child-specific sound settings remain under Sound. Existing APIs and saved preferences are unchanged.

All seven dropdowns use the reusable ThemedSelect button/listbox, with theme-colored selected options, hover states, touch targets, keyboard navigation and type-ahead. A fixed portal avoids clipping inside scrollable modals. Existing controlled values and API callbacks remain unchanged.

Dashboard readability: larger chore titles, status and reward text on both faces, larger completion buttons, responsive three-column desktop chore grid, and a taller minimum card size shared by both faces. Child balance cards have larger name/avatar headings, larger values and labels, theme-matched layered glass and a hover glint. Reduced motion is respected.

Dropdown triggers omit the traveling SVG outline and rotating hover ring. Menu options use local theme highlights rather than persistent overlays, so closing a menu leaves no animation at the removed option's position. Click audio, keyboard focus and the trigger splash are retained.

Parent Rewards defaults to All children, with separate child balances, active rewards, and the last 50 history entries per child. Individual filtering and the independent family approval queue remain available. Removing a reward uses its assigned child's ID. Adding from All children does not preselect an arbitrary child; select recipients in the existing assignment form. Home, Chores, and Rewards no longer require choosing a child; Games has no unrelated child selector. Profile's child-specific settings still require an individual selection. No schema change.

All parent views with child filters now default to All children, including Profile's Children, Sound and Rewards settings. Child settings are displayed in separate named cards. The bulk sound and approval/currency controls require explicit confirmation, operate only on active children in the authenticated parent's family, and update atomically. Currency restrictions are unchanged and a blocked child rolls back the entire bulk change. Password resets and balance changes remain individual, with the actual child ID captured on the relevant card. New rewards from the all-child view initially select all recipients; the assignment checkboxes can be changed before saving. No schema change.

### Repeatable rewards and compact history
Apply `database/011_repeatable_rewards.sql` on the target database before starting this version. Existing prizes remain one-time. Parents can choose one-time or repeatable when creating a reward. Repeatable rewards remain active, with one outstanding request per child/prize at a time; delivery or rejection makes the reward available again. Each redemption has its own charge and history; rejection refunds that request. Reward history is collapsed by default, shows emoji, request date, amount and status, and remains family-scoped. Default new star values are 1 for chores and 10 for rewards; money defaults are unchanged.

### Optional bonus opportunities
Apply `database/012_bonus_opportunities.sql` before starting this version. Home and Chores have a separate Earn Extra Stars panel. Parents can create, edit, archive and assign optional bonus opportunities using the same individual assignments and completion ledger as chores; children never see the empty panel. Bonus tasks do not count toward regular chore progress. Manual bonuses can be claimed when finished; daily and weekly bonuses automatically check eligibility before a claim and approval (daily: all currently scheduled regular chores approved; weekly: seven consecutive days with at least one scheduled regular chore and all approved, ending on the configured weekly due date). Shared regular chores count as satisfied for both when approved. Eligibility uses current active schedules, not historical schedule snapshots. All child bonus claims require parent approval; they are not automatically credited. Existing manual balance awards remain available. Bonus modes are fixed after creation, but names, amount, emoji, color and schedule dates can be edited.

Home now shows balances, progress, approvals and an always-visible expandable bonus section. Regular chore cards are only on Chores for both roles. Bonus type may be edited by a parent after pending claims are reviewed; past credits remain unchanged. Completion success banners are suppressed, while audio and confetti remain. No database migration is required for these layout changes.

### Single consistent Pip voice
Run `npm install` after pulling this update. Pip uses Kokoro 1.2.1, English Heart (`af_heart`) at 0.95 speed, generated on the Node host with the quantized model. The first request downloads model and voice assets from Hugging Face; internet access and sufficient host RAM/disk are required for initialization. Speech text is processed on the Pip host, not sent to a hosted inference API; no child speech audio is persisted to the database. Devices play returned WAV audio using Web Audio. There is no device voice fallback. Existing voice preference fields are retained for backwards compatibility but ignored by this UI. Failed voice requests can be retried from the speaker button. No database migration or paid API key required. The API integration test uses a stub voice generator; actual model loading and playback need a manual test on the host and target devices.

Kokoro uses CPU inference only. The project `.npmrc` skips optional CUDA downloads; if an earlier install failed, run `$env:ONNXRUNTIME_NODE_INSTALL_CUDA = 'skip'` in PowerShell before `npm install`. Voice failures are logged in the host terminal and browser console, without logging requested speech text explicitly.

Pip warms the Kokoro model when the preview/production server starts. Read-aloud buttons queue the first segment for low-priority preparation; a click uses any prepared or already-generating audio immediately, and the next segment is generated during playback. Server WAV cache is family-scoped and limited to 48 MiB/256 entries; client cache is memory-only, limited to 16 MiB/100 entries, and cleared on account switches. No new database storage. Cold or previously unseen speech may still take time; performance must be measured on the actual host and devices.

## Deleting past chores

Apply `database/013_hide_past_chores.sql` before starting this version. It adds one column and changes no existing data.

Apply `database/014_child_nickname.sql` before starting this version. It adds one optional column and changes no existing data. A child's name change is saved as a nickname shown on their own screens; parents keep seeing the name they set.

Apply `database/015_completion_sound.sql` before starting this version. It adds one family setting (the chore-complete sound a parent picks) with a default and changes no existing data.

Apply `database/016_repeatable_bonuses.sql` together with this version: take a Neon backup branch, stop the old server, apply the file, then start the new one. The old code cannot complete chores on the new schema, and the new code cannot load the dashboard on the old one. Manual bonuses get a parent-set daily limit (1 to 5, default 1). Each completion is its own record, so each one is approved, rejected, undone and paid separately. Regular, daily and weekly chores stay once a day.
