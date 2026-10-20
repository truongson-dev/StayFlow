# E20–E25 design readback

Source: Penpot `Extension`, file `cecee76f-984b-8081-8008-9afb55fca645`, page `cecee76f-984b-8081-8008-9afb55fca646`, inspected 2026-09-09 through MCP. This is a design/asset handoff; the screens are not implemented by this change.

The six main boards are 309–310 × 760, intended for the extension side panel. They share the DiD brand symbol, wave artwork, header and language/help footer. The six main boards were visually inspected. `manifest.json` maps the six complete artwork groups to those screens. Hidden layers and individual icon/path exports are excluded from this asset catalog.

| Screen | Structure and actions | Original artwork |
| --- | --- | --- |
| E20 — Đăng nhập | Work email, password/visibility, remember email, forgot-password link, sign-in CTA, staff/account guidance | Brand, wave, reception illustration; building, lock, mail, eye, check, arrow and shield glyphs |
| E21 — Xác thực đăng nhập | Masked email, six OTP slots, validity timer, verify CTA, resend cooldown/ready state, use another account | Brand, wave, shield, info and back glyphs |
| E22 — Quên mật khẩu? | Work email, send-code CTA, neutral account-existence copy, return to sign-in and manager help | Brand, wave, recovery envelope/key artwork and help glyph |
| E23 — Xác minh khôi phục mật khẩu | Recovery stepper, masked email, six OTP slots, verify/resend/change-email controls, spam-folder hint | Brand, wave, mail, info and completed-step check |
| E24 — Đặt mật khẩu mới | Recovery stepper, new/confirm password with visibility controls, 12-character and matching hints, save CTA | Brand, wave, lock, eye, info and validation checks |
| E25 — Mật khẩu đã được cập nhật | Success confirmation, masked account summary and return-to-sign-in CTA | Brand, wave, success check, confetti and empty-desk artwork |

The companion boards document pending states, invalid credentials/codes, expired codes/recovery grant, attempt limits, resend failures/cooldowns, retained input on errors, mismatched passwords, discard confirmation, language/help overlays and the empty-password return after reset. Some board names explicitly describe finite scripted fixtures, demo passwords and an unresolved E01 destination. Those are prototype evidence, not backend contracts. Timers, example OTPs and password rules require comparison with the existing auth feature contracts before implementation.

Future screen composition belongs in extension pages/widgets, consuming the existing headless features/entities and `@di/ui`. The default surface remains the side panel. SVG artwork must be imported from `@di/ui` rather than replaced with visually similar library glyphs.
