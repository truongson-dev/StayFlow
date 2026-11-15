# StayFlow iOS platform services

Local Expo module, autolinked on Apple platforms only, that maps the APNs token from Expo Notifications to a native FCM registration token.

## Rules

- Business actions, session ownership, device registration and navigation stay in TypeScript; the backend receives only the FCM token.
- Android keeps its Expo FCM adapter and does not link this module.
- Firebase configuration comes from `GOOGLE_SERVICES_PLIST` (path) or `GOOGLE_SERVICES_PLIST_BASE64` (inline, via the mobile build wrapper); neither the plist nor APNs keys belong in git.
- Firebase Messaging is pinned to a published Apple pod; the module targets iOS 15.1 (see the podspec).
- Token mapping needs a physical iPhone, APNs capability and the project's APNs credentials in Firebase; Simulator tests prove compilation only.

## Related

- [Mobile app](../../README.md)
