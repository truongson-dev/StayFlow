# Version matrix

| Component | Previous source | Candidate | Scope |
| --- | --- | --- | --- |
| Backend | 0.1.16 | 0.1.17 | Dashboard returns the attention cards each role may open (arrivals, departures, overdue, reservations, open tasks, unsettled debts, low stock), debts only for a StayFlow-PMS hotel; no migration. No new DiFlow event type. |
| Console | 0.1.16 | 0.1.17 | Dashboard attention cards follow the role's permissions; report money columns no longer clip long figures; refreshed product brochure. |
| PWA | 0.1.16 | 0.1.17 | Version bump only; no functional change. |
| Extension | 0.1.16 | 0.1.17 | Version bump only; no functional change. |
| Mobile | 0.1.16 | 0.1.17 | iOS lists scroll to the last row; numbered pager; segmented tabs for Kho and Thu chi; tab names stay clear of the selected pill; check-in scanner centered and Android ignores undecoded QR candidates; dashboard attention cards follow the role. |

| Binary | Previous source | Candidate | Release file |
| --- | --- | --- | --- |
| Android versionCode | CI run number of the 0.1.16 Prod seal run | CI run number of the Prod seal run (not bumped by hand; `app.json` keeps only the local default 16) | `stayflow-v0.1.17.apk`, `stayflow-v0.1.17.aab` |
| iOS CFBundleVersion | 17 | 18 | `stayflow-v0.1.17.ipa` |
| Extension package | 0.1.16 | 0.1.17 | `stayflow-extension-v0.1.17.zip` |
