# iOS data inventory

This documents the version 1.0 privacy policy and App Store Connect answer set for the production
iOS app and public site. Android is deferred. Re-check all privacy manifests in the final archive
before each submission because native SDK updates can change its declarations. Follow the
[iOS release runbook](ios-release-runbook.md) and [native privacy checks](development.md#native-privacy-checks).
Historical archive and submission evidence is in [the release record](releases/1.0.md).

## App data flows

| Data | Where it comes from | Leaves the device | Linked to an account | Purpose | Visibility, retention, and deletion |
| --- | --- | --- | --- | --- | --- |
| Email address | Email-code or password sign-in, Apple, or Google through Clerk | Yes: Clerk; Convex may receive it as a token claim. Current versions do not store it, but earlier versions could save it as a private admin label | Yes | Authentication, account display | Private. Clerk retains it while the account exists and deletes the user during in-app account deletion. Convex uses the token identifier for ownership. Public bylines and admin labels never display an email address, including legacy labels, which are deleted with the account. |
| Name | App display name chosen after first sign-in. The Apple/Google profile name is suggested; users can use any name or a generated anonymous name | Yes: Clerk and Convex | Yes | Profile display, public contributor byline, admin label | App display names are stored in Convex profiles and update existing bylines when changed. Accounts without a saved name appear as "Anonymous Skater" plus a number derived from the account identifier. Public bylines exclude email-shaped names. The profile and submitted content are deleted with the account. |
| User and provider identifiers | Clerk user ID, Clerk token identifier, Apple/Google external-account identifier, session identifiers | Yes: Clerk, Convex, and the selected sign-in provider | Yes | Authentication, ownership, authorization, moderation, account deletion | Private except for the resulting contributor byline. Clerk and Convex identity records are deleted by in-app account deletion. A Clerk session token is encrypted locally with iOS SecureStore and cleared on sign-out or deletion. |
| Spot content | Name, types, bust factor, surface, notes, and coordinates entered by a contributor | Yes: Convex | Yes | Build and maintain the spot map | Pending content is visible only to its owner and administrators. An edit to a live spot, with its photos and an optional note to the reviewer, stays private to the owner and administrators until approved, and is deleted when withdrawn, discarded, or the spot or account is deleted. Approved content and its contributor name are public until the owner deletes it, an administrator removes it, or the account is deleted. An admin removal keeps only an owner-visible notice; photos, coordinates, and notes are deleted. |
| Photos | Images selected from the photo library | Yes: Convex storage | Yes | Illustrate a submitted spot | Resized and re-encoded on the device before upload. Admins can add spot photos only to an empty gallery with owner permission; permission and owner notification state are private. Pending photos are private to the owner and administrators; approved photos are public. Removed when replaced, when the spot or account is deleted, or when an administrator removes the spot. Failed saves normally discard fresh uploads; any unattached remainder is removed with the uploader's account. |
| Favourites | A signed-in user's save/unsave actions | Yes: Convex | Yes | Sync a private saved-spots list | Private. Kept until unsaved, the spot is deleted, or the account is deleted. |
| Fix submissions | Photos of a fix someone made to a spot tagged Needs work, an optional note, and the sender's identifier | Yes: Convex and its storage | Yes | Credit the person who fixed a spot, after admin review | Pending photos and the note are private to administrators. Approved photos are public on the spot with the sender's display name; the note stays private. Rejected photos are deleted. Approved photos remain until an administrator removes them, the spot is deleted, or the sender deletes their account. |
| Reports | Reported spot, selected reason, optional details, reporter identifier, and required dead-spot evidence photos | Yes: Convex and its storage | Yes | Private review, safety, and abuse handling | Reports and evidence are private to admins; photo upload access is checked against the reporter. Reports and evidence are deleted after resolution, spot deletion, or reporter account deletion. Unattached evidence uploads expire after 24 hours. Resolved removals retain a count, not reporter identities or evidence. |
| Moderation and standards records | Standards acceptance, review decisions (including an administrator's Request changes or Send edit back message and the contributor's optional reply note), confirmed removals, bans, administrator identifiers | Yes: Convex | Yes | Enforce the community standards and explain restrictions | Private to the affected user and administrators as applicable. A user's own records and removal notices are deleted with their account. If an administrator deletes their account, decisions about other users remain but the administrator identifier is removed. |
| Updates | Review outcomes for spots a user added or reported: a spot or an edit going live, sent back or removed (with the administrator's message to the owner), and whether a reported spot stayed up | Yes: Convex | Yes | Tell contributors and reporters what happened to their submission or report | Private to the recipient, with a read time once seen. Records no sender, so an administrator's account deletion leaves them intact. A reporter's update names the spot and their own report reason, never the owner or the message to the owner. Deleted with the recipient's account. |
| Temporary Apple deletion token | A fresh Apple authorization code exchanged during account deletion | Yes: Apple and Convex | Yes | Revoke Sign in with Apple before deleting the account | Private. Removed immediately after successful revocation. An abandoned retry record expires within seven days. |
| Current precise location | iOS location permission and Core Location | Yes: the Google map SDK processes it; Convex receives it only when the user deliberately uses it as a submitted spot coordinate | A submitted spot coordinate is linked; ordinary map use is not linked by YYC Skate Spots | Blue dot, distances, nearby filtering, map centring, and optional spot placement | Held in app memory for the current session; YYC Skate Spots does not store location history. A submitted spot coordinate follows the spot-content rules above. |
| Map and SDK service data | Google Maps SDK requests and interactions | Yes: Google Maps Platform | Google Maps 9.4.0 declares Device ID and Other Data Types linked; the additional react-native-maps manifest declares User ID linked. Product interaction, crash, and performance data are unlinked in both manifests | Map functionality, service analytics, security, reliability, support, and capacity | Both bundled declarations mark the collected data as not used for tracking. Google controls its service-log retention under its published policies. See the archive reconciliation below. |
| Search and filter text | Map search and filters | No app-backend transmission | No | Filter the already-loaded spot list | Held in app memory only. Map camera interactions can still form part of Google Maps' unlinked product-interaction data. |
| Reverse-geocoded address | A spot coordinate sent through the iOS geocoder | Processed by Apple operating-system services | No app account linkage | Display a readable address for a spot | Held in memory for display; YYC Skate Spots does not write the result to Convex. |
| Directions request | Spot name and coordinates passed to Apple Maps or Google Maps after a tap | Yes: the maps app selected by the user | Governed by that maps app | Open turn-by-turn directions | YYC Skate Spots does not retain the request. |
| Shared spot link | Public spot identifier in `https://yycskatespots.com/share?id=…` | Yes: iOS share-sheet recipient and Cloudflare when opened in a browser | Link identifies a spot, not the sender | Open the spot in-app or show the static App Store fallback | The static fallback does not fetch the spot record. Cloudflare may retain ordinary web request logs under its policy. |
| Support email | Sender address, message, and optional attachments chosen in the user's email app | Yes: sender's mail provider and Cloudflare Email Routing | Linked to the sender address they use | Answer support, privacy, safety, and abuse requests | Routed to the app operator's mailbox and deleted when no longer needed to resolve or document the request. Earlier deletion can be requested at `support@yycskatespots.com`. |

## Planned day-one patch: private report evidence

Dead-spot reports require 1–3 photo-library images, resized and re-encoded before upload.
Evidence is linked to the reporter and returned only by administrator queries. It is deleted
with the report after a moderation decision, spot deletion, or reporter account deletion.
Unsubmitted report uploads expire after 24 hours; failed submissions also attempt immediate
cleanup. This adds a private moderation use of photos to the data flows above.

## Planned day-one patch: admin-added spot photos

Contributors can permit the administrator to fill an empty spot gallery. Permission is off
unless explicitly granted and can be withdrawn before the upload. The administrator can add
photos but cannot edit spot details through this workflow. These photos follow the existing
spot visibility and deletion rules and remain under the spot owner's control. Deleting the
administrator's account does not delete photos already attached to another contributor's spot.
An owner-only unread flag marks the addition until the owner opens the spot. Photo permission
and notification state are deleted with the spot. Push delivery is deferred to issue #62.

## Providers in the shipped service

| Provider | Role | End-user data involved |
| --- | --- | --- |
| Clerk | Authentication, user profile, sessions, role claim | Email, name, sign-in method, user/provider identifiers, sessions, administrator role |
| Convex | Database, authenticated functions, and photo storage | User identifier, spot content, photos, favourites, reports, moderation, standards acceptance, temporary account-deletion state |
| Google Maps Platform | In-app Google map | Precise location for functionality; SDK-declared device ID, Other Data Types, product interaction, crash, and performance data; User ID declared by the Maps wrapper; request metadata including IP address, time, app, and SDK version |
| Apple | Sign in with Apple, Core Location/geocoder, SecureStore, Maps handoff, share sheet | Data chosen for Apple sign-in, current location and geocoding inputs, encrypted local session material, and data passed to Apple features at the user's request |
| Google Identity | Optional Google sign-in through Clerk | Google account identity and OAuth session data |
| Cloudflare | Static public pages and inbound support-email routing | Web request metadata and support messages |

Expo Application Services builds the binary but is not an end-user runtime data recipient in the
production app. The app includes no advertising SDK, independent analytics SDK, or crash-reporting
SDK. Google Maps' own SDK collection still needs to be disclosed.

## App Store Connect answer set

These are the maintained version 1.0 answers. Compare them with the selected archive before
submission, and enter any changes separately in App Store Connect.

| Apple data type | Collected | Linked | Tracking | Purposes |
| --- | --- | --- | --- | --- |
| Contact Info → Name | Yes | Yes | No | App Functionality |
| Contact Info → Email Address | Yes | Yes | No | App Functionality |
| Location → Precise Location | Yes | Yes when saved as a submitted spot; otherwise unlinked | No | App Functionality |
| User Content → Photos or Videos | Yes | Yes | No | App Functionality |
| User Content → Other User Content | Yes | Yes | No | App Functionality |
| Identifiers → User ID | Yes | Yes | No | App Functionality; Analytics declared by the Maps wrapper |
| Identifiers → Device ID | Yes, by Google Maps SDK, including its device identifier and logged device IP address | Yes | No | App Functionality; Analytics |
| Usage Data → Product Interaction | Yes: linked favourites/standards activity and unlinked Google Maps interaction data | Yes | No | App Functionality; Analytics |
| Diagnostics → Crash Data | Yes, by Google Maps SDK | No | No | Analytics |
| Diagnostics → Performance Data | Yes, by Google Maps SDK | No | No | Analytics |
| Other Data → Other Data Types | Yes, declared by Google Maps 9.4.0 | Yes | No | Analytics |

Overall tracking answer: **No**. Data is not used for third-party advertising, the developer's
advertising or marketing, or tracking across other companies' apps and websites.

App Store Connect has no standalone IP-address data type. Following Apple's guidance for stored IP
addresses, Google's logged device IP is conservatively included under **Identifiers → Device ID**.
The purposes reflect Google's stated use of Maps Platform logs and the SDK manifest: Analytics for
product improvement, and App Functionality for support, operations, security, and capacity.

## Google Maps archive reconciliation

Checked against TestFlight 1.0.0 (7), EAS build
`d49094f4-1072-496a-a226-8a1d5faa44c2`, on September 23, 2026.

The archive contains two distinct Maps declarations:

| Source | Archive path below `Payload/YYCSkateSpots.app/` | Relevant declarations |
| --- | --- | --- |
| Google Maps SDK 9.4.0 | `GoogleMapsResources.bundle/GoogleMaps.bundle/PrivacyInfo.xcprivacy` | Device ID: linked, Analytics and App Functionality. Other Data Types: linked, Analytics. Neither is used for tracking. |
| react-native-maps 1.27.2 wrapper | `GoogleMapsPrivacy.bundle/GoogleMapsPrivacy.bundle/PrivacyInfo.xcprivacy` | Device ID: unlinked, Analytics and App Functionality. User ID: linked, Analytics. No Other Data Types entry. None is used for tracking. |

The wrapper's copy matches the installed npm package. The SDK's copy matches the parsed manifest
in [Google's published 9.4.0 archive](https://dl.google.com/dl/cpdc/006c69f02623edc7/GoogleMaps-9.4.0.tar.gz),
at `Maps/Resources/GoogleMapsResources/GoogleMaps.bundle/PrivacyInfo.xcprivacy`.
That vendor manifest's SHA-256 is
`47734417f3f8617743fdfa6efdda9df04664f8a91519ff22208df9f022598501`.
The build log confirms CocoaPods installed GoogleMaps 9.4.0; the wrapper's podspec pins that version.

The earlier answer set relied on the wrapper copy. It missed the SDK's linked Device ID and
Other Data Types declarations. The corrected answer set includes both manifests' declarations;
an unlinked declaration in the wrapper does not override linked collection declared by the SDK.
User ID retains Analytics because the shipped wrapper still declares that use. The Google SDK
manifest does not describe the individual fields within Other Data Types, so this inventory does
not infer them from the category name.

Apple's linked-data classification includes linkage through a device, even when the user has no
YYC Skate Spots account. It is separate from tracking. Google says its SDK manifests cover data
collected always or by default and recommends inspecting the built archive. Do not edit or remove
either vendor manifest to make it agree with a previous checklist.

For App Store Connect, set Device ID to linked for both Analytics and App Functionality, and add
Other Data Types for Analytics, linked, not used for tracking. No binary rebuild is needed for
these answer changes. Repository edits do not publish App Store Connect answers; record the
dashboard verification separately in the candidate record.

These two corrections were published in App Store Connect on September 23, 2026. Reloading the
App Privacy page confirmed 11 collected data types, linked Device ID and Other Data Types, the
purposes above, and no tracking disclosure. The remaining nine data-type answers were unchanged.

## Evidence

- App schema and deletion: `convex/schema.ts`, `convex/accountDeletion.ts`
- Spot, report, and favourite lifecycles: `convex/spots.ts`, `convex/reports.ts`, `convex/favorites.ts`
- Location, maps, photos, and directions: `src/lib/use-user-location.ts`,
  `src/components/location-picker.tsx`, `src/lib/spot-photos.ts`, `src/lib/open-directions.ts`
- Authentication and local session storage: `src/components/sign-in-view.tsx`,
  `src/app/_layout.tsx`
- Installed SDK declarations:
  `node_modules/react-native-maps/ios/PrivacyInfo.xcprivacy` and
  `node_modules/react-native-maps/ios/AirGoogleMaps/Resources/GoogleMapsPrivacy.bundle/PrivacyInfo.xcprivacy`
- Google Maps 9.4.0 resource manifest from the archived binary and the matching vendor download,
  as documented above. The npm wrapper's manifest alone is not a complete SDK inventory.
- [Apple's definitions of linked data and tracking](https://developer.apple.com/app-store/app-privacy-details/)
- [Apple App Privacy reference](https://developer.apple.com/help/app-store-connect/reference/app-information/app-privacy)
- [Apple App Review Guidelines 5.1.1](https://developer.apple.com/app-store/review/guidelines/#privacy)
- [Google Maps Platform data collection, use, and retention](https://developers.google.com/maps/security/compliance/security-compliance#data-collection-usage-and-retention)
- [Google Maps SDK for iOS privacy guidance](https://developers.google.com/maps/documentation/ios-sdk/apple-privacy-policy)
