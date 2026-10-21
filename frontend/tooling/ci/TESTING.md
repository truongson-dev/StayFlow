# Risk-based test portfolio

Test at the lowest boundary that can demonstrate the behavior. Test count and a fixed unit/integration/E2E ratio are not acceptance criteria. This portfolio review covers the current suite categories and all six Android flows; it is not a claim that every backend test assertion has been individually audited.

| Existing category                    | Decision    | Reason                                                                                                                                |
| ------------------------------------ | ----------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Backend small/domain/application     | Keep        | Rules and edge cases belong here; do not repeat pricing/stock/state combinations through UI.                                          |
| Backend integration/migration        | Keep        | Real persistence, transactions, isolation and migration semantics cannot be proved with mocks.                                        |
| FE unit/controller/platform adapters | Keep        | Fast state-machine, transport and error mapping checks.                                                                               |
| service-core/checkin/mobile          | Keep        | Actual HTTP and disposable backend; no browser/device startup needed for API behavior.                                                |
| component-ui/console/extension/pwa   | Keep        | Synthetic HTTP or UI preview; browser execution alone does not make these full E2E.                                                   |
| journey-console/extension/pwa        | Keep        | Real UI/API seams and critical user journeys. No arbitrary quota reduction.                                                           |
| Android invalid credentials          | Move        | Real API/controller rejection plus real page/LoginPanel rendering; language selection/persistence remains in the native login helper. |
| Android OTP/session restoration      | Keep native | Keyboard/input, real OTP, duty gate and persistence after process restart.                                                            |
| Android task/chat                    | Keep native | Actual navigation, sending and reopening persisted conversation.                                                                      |
| Android notification                 | Keep native | Notification entry navigates to the actual conversation and persists read state; this does not prove FCM delivery.                    |
| Android photo evidence/completion    | Keep native | Platform photo picker, upload, draft/back navigation and completed-state UI.                                                          |
| Android settings/end shift/sign out  | Keep native | Persisted off-duty and signed-out gates after restart. Do not replace these with storage mocks.                                       |

## Moved behavior: invalid credentials

- `app/mobile/src/app/bootstrap/authentication-live.test.ts`: real invalid password produces401; mobile controller stays at sign-in with credential error, no OTP challenge and no authenticated session.
- `app/mobile/src/app/bootstrap/authentication-controller.test.ts`:400/401 mapping and session/challenge invariants with the real feature/runtime and synthetic transport.
- `app/mobile/src/pages/authentication/ui/authentication-page.test.tsx`: actual AuthenticationPage and shared LoginPanel render a visible alert on the login form, without an OTP field or misleading network error. Only the device-layout shell is substituted; React server rendering does not prove native geometry/touch behavior.
- `tooling/verification/mobile/helpers/select-language.yaml`, still invoked by native01-session: language selection and persistence across restart remain on device.
- The native successful sign-in still proves input/submit wiring. The new service test proves rejection through the actual backend; the component test proves rejection presentation. We no longer replay that negative path through a device on every run.

Before removing the native negative flow, run all three replacement layers. Controlled mutations must show the component test rejects hidden error presentation and the controller test rejects mapping credential errors to network errors. Restore mutations immediately. Benchmark includes the added lower-tier work, not just time removed from native.

## Future changes

For each new E2E, name the customer risk, the integration/platform seam it alone proves, and existing lower-tier coverage. Move edge-case matrices downward only after replacement proof. Never obtain a green/fast run by skipping tests, relaxing assertions or moving them to release-only without an explicit portfolio decision. Production escapes get a regression at the appropriate boundary.

References: [Practical Test Pyramid](https://martinfowler.com/articles/practical-test-pyramid.html), [Google: How Much Testing Is Enough?](https://testing.googleblog.com/2021/06/how-much-testing-is-enough.html), [Testing Trophy](https://kentcdodds.com/blog/the-testing-trophy-and-testing-classifications).
