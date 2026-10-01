# Definition
Đây là dự án StayFlow làm về phía vận hành khách sạn, sử dụng công nghệ BPMN để phân tích điểm nghẽn, tối ưu, ... Và lớp thu dữ liệu từ các luồng của StayFlow. Tập trung chính bao gồm khâu checkin, checkout và xử lý yêu cầu buồng phòng của khách cũng như tương tác nội bộ của các nhân viên. Android Mobile first

## Onboarding
- Verify trước khi báo cáo; đọc README.md và các convention theo scope.
- frontend/README.md — FSD, shared UI và các bước kiểm chứng frontend

## Project
- Tech:
    - FE: WXT/Nextjs/TypeScript extension and Expo/React Native Android app
    - UI: one shared Tamagui library `@di/ui`; headless business packages follow FSD
    - BE: Kotlin, Java 21, Spring Boot, Maven, JPA
    - DB: PostgreSQL
    - Architecture: bounded contexts with domain/application and ports/adapters; REST at the boundary
- Status: active

## Rules
- KHÔNG cài phần mềm khi chưa hỏi user
- KHÔNG commit/push khi chưa hỏi user
- KHÔNG tự ý nâng hoặc tạo version mới khi chưa có confirm của tôi. "Version" gồm mọi loại, không chỉ thư viện:
    - Dependency, runtime, tool, base image Docker, action CI. Ngoại lệ đã duyệt sẵn: bump patch/minor để vá CVE; lên major vẫn phải hỏi.
    - Migration DB: không tạo file `V<x_y_z>` mới khi đang có một file chưa phát hành. Thay đổi mới được append thành một section ở cuối file đó. Chỉ khi file đó đã lên staging trong một rc mới được dùng file mới.
    - Version app hoặc release (`pom.xml`, `package.json`, `app.json`, Dockerfile, tag): chỉ đổi ở bước release-prep đã được giao.
    - Version model BPMN, version contract API hoặc schema sự kiện gửi DiFlow: chỉ tạo version mới khi thiết kế đã được chốt.
    - Khi không chắc một thay đổi có phải là lên version hay không, hỏi trước.
- KHÔNG tự ý implement khi chưa rõ nghiệp vụ, bằng không sau này app sẽ vỡ do nghiệp vụ sai ở những chi tiết nhỏ
- KHÔNG sử dụng absolute position, chỉ sử dụng auto layout trong các task làm frontend (ngoại trừ dùng có chủ đích thực sự cần thiết)
- BẮT BUỘC phải qua hai màng lọc mới được định nghĩa là done: (1) Chức năng đúng và qua test (2) Tuân theo tuyệt đối convention trong codebase và trách nhiệm của từng folder.

## Deep Context (doc khi can)
- ARCHITECTURE.md — kien truc chi tiet
- DEPLOY.md — dev instance cho coding agent: vong doi, tu ngu sau 30 phut ranh va tu thuc khi co request; BAT BUOC doc truoc khi dung `compose.sh`

## High-Level Codebase

```text
repo/
├── backend/
│   ├── pom.xml
│   ├── src/main/kotlin/com/diid/stayflow/
│   │   ├── authentication/   # Identity, credentials, OTP and sessions
│   │   ├── authorization/    # Permission catalog and explicit staff grants
│   │   ├── property/         # Accommodations and room catalogs
│   │   ├── booking/          # Bookings, reservations, check-in/checkout and Guest credentials
│   │   ├── guest/            # Submitted groups, common guest data and encrypted sensitive data
│   │   ├── staff/            # Staff profiles, shifts and activity
│   │   ├── task/             # Task lifecycle, routing and SLA
│   │   ├── communication/    # Chat, media, channel membership and voice
│   │   ├── notification/     # Staff and Owner inbox, read state and FCM push delivery
│   │   ├── analytic/         # BPMN event log (diflow_outbox) and DiFlow delivery
│   │   ├── configuration/    # Business policies and system flags
│   │   ├── pricing/          # Room-type rates, seasonal rules and vouchers
│   │   ├── billing/          # Booking folios, charges, payments and refunds
│   │   ├── finance/          # Cash shifts, cash book and receivable/payable debts
│   │   ├── inventory/        # Suppliers, catalog items, stock documents and service orders
│   │   ├── einvoice/         # E-invoices and MISA provider integration
│   │   ├── reporting/        # Read-only dashboard, reports, exports and night audit
│   │   ├── dataimport/       # Bulk catalog import from Excel through the owning contexts' use cases
│   │   ├── agency/           # Agency accounts and client management
│   │   ├── support/          # Support tickets, replies and attachments
│   │   ├── subscription/     # Plan catalog, Owner subscriptions, capacity, trial and payment QR
│   │   ├── audit/            # Append-only hotel business audit history
│   │   ├── chatbot/          # Read-only AI assistant, conversations and token budget
│   │   ├── pmsautomation/    # PMS screen-navigation graph, verified recipes and Jev/LLM calls
│   │   └── shared/bootstrap/ # Application wiring; no shared business model
│   └── src/{main,test}/resources/ # Runtime config, migration, seed and test fixtures
├── frontend/
│   ├── app/extension/        # WXT/React receptionist application
│   ├── app/mobile/           # Expo/React Native staff app and Android plugins
│   ├── app/pwa/              # Next.js guest service application
│   ├── app/console/          # Next.js Owner/Agency/Admin application
│   ├── packages/             # shared, entities, features and @di/ui
│   └── tooling/              # ESLint boundaries, contracts and live verification
├── infrastructure/
│   ├── ci/                   # CI runner, image sources and Waydroid host tooling
│   └── deployment/           # development (dev Compose stack), staging, production (blue/green), distribution
├── .github/workflows/        # Backend/frontend CI, backend image build and blue/green deploy/ops
├── ARCHITECTURE.md           # Backend ownership and dependency conventions
├── DEPLOY.md                 # Dev instance lifecycle, idle sleep and wake for coding agents
└── VERSION_MATRIX.md         # What the current release changes per component
```

## Project-specific rules
- Các giá trị contract-facing trong DB/datagen phải bám đúng tài liệu contract FE/BE đã verify; không tự thêm enum/role/type/status ngoài contract.
- Khi contract có ví dụ mâu thuẫn với bảng `Constraints`, ưu tiên `Constraints` làm nguồn chuẩn để seed và document.
- `is_active` trên các bảng auth/staff là phần mở rộng deliberate để hỗ trợ soft-delete/inactivation trong DB; không tự ý bỏ qua khi chỉnh datagen hoặc schema docs.

## Quy trình làm việc

### Nhận việc và nghiệp vụ
- Đọc convention theo scope trước khi sửa: CLAUDE.md, ARCHITECTURE.md, `backend/README.md`, `frontend/README.md`, `infrastructure/deployment/*/README.md`.
- Nghiệp vụ chưa rõ thì hỏi user. Nếu user đã ủy quyền tự quyết, chọn theo PMS thực tế (Opera, Cloudbeds, Mews, ezCloud, luật Việt Nam) và ghi nguồn vào commit body cùng báo cáo. Không bịa quy tắc âm thầm.
- Trước khi sửa bắt buộc đọc tầng application/use case của mọi context liên quan, lần tới gốc: fix đụng use case nào, context nào gọi vào, luồng nào phụ thuộc, tới cả các frontend, push, job, DiFlow và báo cáo. Nếu fix làm ảnh hưởng chỗ khác, dừng lại và hỏi user quyết định tradeoff nghiệp vụ, không tự chọn.
- Không bàn lại thiết kế user đã chốt có chủ đích (ví dụ tài khoản review OTP cố định). Rủi ro chỉ nêu sau khi đã suy xét đủ ngữ cảnh.

### Workspace
- Hạn chế dùng worktree; chỉ tạo khi thật cần (ví dụ làm song song nhiều việc). Nếu dùng: một việc một worktree dưới `.worktrees/<việc>`, tạo từ `origin/develop`. Không sửa worktree của người khác.
- PR của worktree merge xong thì xóa ngay: `destroy --yes` dev instance, `git worktree remove`, xóa branch local và remote đã merge.
- Chuyển sang việc khác mà worktree cũ vẫn còn thì phải hỏi user để xóa ngay, không để tồn lại rồi quên.
- Dev instance chạy qua `infrastructure/deployment/development/compose.sh` theo từng worktree; đọc `DEPLOY.md` trước khi dùng.
- Khi có nhiều repo hoặc checkout trùng tên, chỉ sửa repo trong workspace đang làm hoặc đường dẫn user chỉ định rõ cho task. Không chọn repo khác chỉ vì trùng tên.
- Trước khi sửa, xác minh đường dẫn thực và git root của repo đích; worktree riêng phải nằm trong repo thuộc phạm vi đó. Kiểm tra file đích không trỏ qua symlink sang checkout khác.
- CẤM sửa, sao chép hoặc đồng bộ thay đổi sang repo/checkout cùng tên ở đường dẫn khác nếu user chưa giao rõ. Quy tắc này áp dụng cả cho script, tool và agent được giao việc. Chưa xác định được repo đích thì hỏi user trước khi sửa.
- Không `destroy --all` (cùng UID là xóa luôn instance người khác), không `git stash` trần, không `pkill -f` hay `grep | kill` (giết theo PID), không `docker system/volume prune`, không `waydroid status`.
- Tài nguyên dùng chung (DiFlow dev, instance người khác, runner srv, prod) chỉ đọc, trừ khi được giao rõ.
- Android CI trên test worker dùng container lâu dài `stayflow-ci-android-persistent`, label `io.stayflow.lifecycle=keep-running-do-not-cleanup`. KHÔNG stop/down/rm/prune, dùng làm dev, hoặc chạy test trực tiếp trên container này. Chỉ supervisor `infrastructure/ci/runner/android-gpu.py` được mượn qua `android-gpu.lock`; đọc mục Persistent Android CI trong `infrastructure/ci/runner/README.md` trước khi đụng tới. Cleanup chỉ xóa app/dữ liệu phiên test, giữ container và Android sống. Thay image/cấu hình hoặc dựng lại container cần user giao rõ.

### Kiểm chứng trước khi push
- Bật hook một lần cho mỗi clone: `git config core.hooksPath .githooks`. `pre-commit` chạy ktlint, prettier và eslint trên file đã stage; CI vẫn là chốt cuối.
- Backend: `./mvnw -o clean test-compile` (tránh xanh giả do class cũ trong `target/`), chạy test class bị ảnh hưởng (Testcontainers Postgres), kiểm tier bằng `backend/ci/portfolio.py`; test Spring mới phải có `@Tag("integration")`.
- Frontend: typecheck, eslint, prettier, vitest trên package đã chạm, `pnpm contracts:check`. Với mỗi app đã chạm: `node tooling/ci/check.mjs build <app>` rồi `FE_BUILT_APPS=<app> node tooling/ci/run-tests.mjs component-<app>`.
- Đổi nghiệp vụ thì cập nhật luôn các journey live chỉ chạy trên `release/**` (ví dụ PWA live), nếu không CI nhánh release sẽ đỏ.
- Mobile POST không body (expo/fetch gửi 1 byte `0x00`): input tùy chọn đặt ở query param, không dùng `@RequestBody(required = false)`.

### Phân tầng kiểm thử theo rủi ro
- Chọn tầng thấp nhất có thể bắt đúng lỗi. Không lấy số lượng E2E, tỷ lệ 70/20/10 hoặc coverage dòng làm chỉ tiêu chất lượng.
- Quy tắc tiền, giá, kho, trạng thái và trường hợp biên: ưu tiên domain/application test qua hành vi công khai, không kiểm chi tiết implementation hoặc mock mọi lời gọi nội bộ.
- Transaction, đồng thời, idempotency, cách ly tenant, mapping/persistence: integration/API với DB thật. Mock không chứng minh được những ràng buộc này.
- Hiển thị, validation, điều hướng cục bộ và phối hợp component: component test. Chạy bằng Playwright không tự động có nghĩa là E2E; phân loại theo dependency thật/giả.
- E2E giữ cho hành trình quan trọng xuyên UI–API–DB và hành vi nền tảng không chứng minh được ở tầng thấp (native picker, phiên sau restart, điều hướng từ notification). Không lặp cả ma trận nghiệp vụ qua UI.
- Trước khi giảm một kiểm tra E2E: ghi rõ rủi ro, assertion bị chuyển, test thay thế và phần vẫn cần E2E. Chạy test thay thế xanh và kiểm chứng nó bắt được lỗi mục tiêu bằng hồi quy hoặc mutation có kiểm soát; khôi phục mutation ngay sau kiểm tra.
- Không đổi test thành skipped, nới assertion/timeout hoặc chuyển sang release-only chỉ để làm PR xanh/nhanh. Thay đổi phạm vi phải có bằng chứng bảo vệ hành vi tương đương và cập nhật portfolio/report verifier.
- Chỉ giảm phần thực sự trùng; không loại test có giá trị chỉ vì nó chạy chậm. Lỗi lọt production phải bổ sung regression ở tầng phù hợp, không mặc định thêm một E2E mới.
- Benchmark trước–sau cùng source ứng dụng, thiết bị, cache và phạm vi lifecycle; tính cả test thay thế. Báo riêng thời gian từng tầng, thời gian tổng, fail/skip và giới hạn mẫu đo; không suy tốc độ toàn CI từ một suite.

### Commit, PR và CI
- Conventional commit theo `git log`, mỗi nhóm fix một commit sạch. PR vào `develop`; gom một batch fix song song vào một PR để chỉ tốn một lượt CI.
- Runner CI dùng chung, CPU giới hạn: mỗi lúc chỉ một lượt CI cho cả StayFlow và DiFlow, kiểm runner rảnh trước khi push. Không vòng lặp retrigger, không force-push để chạy lại CI.
- Job đã biết flaky (iOS `testNativeSignInFieldsAcceptInput`, Waydroid boot/ADB timeout) chỉ rerun đúng một lần qua API `.../actions/runs/{run}/jobs/{job}/rerun`. Đỏ lần hai là lỗi thật: điều tra, sửa, ship lại.
- Tự theo dõi CI tới khi có kết quả; đỏ thì xử lý ngay, không chờ nhắc. Watcher chờ trên dòng log hoặc PID, không dùng `pgrep -f` với pattern trùng chính lệnh watcher.
- CVE: bump patch/minor vá advisory thì làm chủ động. Exception có hạn `until` trong `frontend/tooling/ci/cve-exceptions.json` chỉ khi chưa có bản vá hoặc phải lên major; lên major phải hỏi user.

### Migration
- Mỗi version chỉ có một file `V<x_y_z>__*.sql` chưa phát hành; thay đổi mới append thành một section có chú thích ở cuối file đó. Không sửa migration đã phát hành.
- Migration đã lên staging trong bất kỳ rc nào cũng đóng băng: thay đổi tiếp theo dùng migration mới, không sửa checksum hay chạy Flyway repair.
- Seed dev mang version app: `V<x_y_z>__seed_dev_test_data.sql` (`MigrationVersionTest` kiểm).
- Đổi schema thì mở rộng `DatabaseScriptsPostgresTest`.

### Release (Gitea `PhucBruh/stayflow`)
1. Release-prep: bump version ở mọi nơi bản trước đã bump: `backend/pom.xml`, Dockerfile, `package.json` của app và package, `app/mobile/app.json` (`version`/`buildNumber` iOS; **không** bump Android `versionCode` bằng tay: nó là số run CI của Prod seal, `app.json` chỉ giữ giá trị mặc định cục bộ), các docs nêu version. Cùng bước này viết ghi chú App Store của bản đó vào `infrastructure/deployment/distribution/release-notes/X.Y.Z.txt` (tiếng Việt, 1 đến 4000 ký tự, nguồn duy nhất); thiếu hoặc rỗng thì Prod seal dừng ngay từ `seal.py precondition`. Bản iOS tự gửi App Store review sau khi CD upload IPA và tự báo cập nhật khi Apple phát hành, không cần thao tác tay trên App Store Connect.
2. Tạo nhánh từ `develop`, `git merge --no-ff origin/main` (block_on_outdated), push lên `prep/vX`, tạo `release/vX` qua API `POST /branches`.
3. CI chạy khi push `release/**`; PR `release/vX` → `main` merge khi hai merge gate xanh.
4. `release/**` chỉ nhận PR từ `develop`: muốn sửa nhánh release thì merge bản sửa vào `develop` rồi cắt lại nhánh release, không mở PR sync.
5. Tag `vX` trên merge commit của `main`. Từ 0.1.3, Gitea release bắt buộc đủ bộ file, thiếu một file là release chưa xong:
   - `stayflow-vX.apk`: cài trực tiếp, ký release key;
   - `stayflow-vX.aab`: bản đưa lên Play Store;
   - `stayflow-vX.ipa`: bản đưa lên App Store/TestFlight, provisioning profile App Store; ghi rõ build number và commit build;
   - `stayflow-extension-vX.zip` và `SHA256SUMS` cho mọi file. Tải lại và chạy `sha256sum -c` sau khi upload.
6. Mỗi nhánh một protection rule riêng; không gộp `main, develop, release/**` vào một rule (Gitea coi cả chuỗi là một glob, không bảo vệ gì).

### Production
- Làm theo `infrastructure/deployment/production/README.md`. Backend prod chạy blue/green qua `infrastructure/deployment/production/backend/bg.sh`; PWA, Console, DB và LiveKit chạy manual Compose.
- Runbook trước, khảo sát prod chỉ đọc. Trước mọi migrate: `pg_dump -Fc`, sha256, `pg_restore --list`; tập dượt nâng cấp và rollback trên bản sao DB. Dừng ở kết quả bất thường đầu tiên, không tự chế cách sửa phá hủy.
- Khi StayFlow gửi loại event mới cho DiFlow, deploy DiFlow trước StayFlow.

### Tài liệu
- Tài liệu dự án do bên khác quản lý. KHÔNG tạo file tài liệu mới hay thư mục `docs/`, KHÔNG sửa tài liệu khi không cần.
- Chỉ sửa README khi thay đổi làm sai lệnh chạy, cấu hình, cấu trúc thư mục hoặc convention của chính folder đó. Không ghi lịch sử, nhật ký deploy, kết quả kiểm thử, giải thích tính năng hay ghi chú theo PR vào README.
- README viết theo khung cố định, tiếng Anh, gạch đầu dòng ngắn:
  - README module: 1 câu mô tả, rồi Overview, Getting started, Commands, Configuration, Project structure, Conventions, Testing, Related (bỏ mục rỗng). Tối đa khoảng 200 dòng; README vận hành (production, staging, distribution, CI runner) khoảng 250 dòng và giữ mục Operations chỉ gồm lệnh.
  - README slice FSD (`pages/`, `widgets/`, `features/<slice>/`): tiêu đề, 1 câu, public API.
  - README gốc giữ đúng các mục: Features, Architecture, Tech stack, Getting started, Repository structure, Documentation, Contributing.
- `VERSION_MATRIX.md` chỉ có 1 tiêu đề ngắn và bảng, cập nhật ở bước release-prep.
- `CLAUDE.md` là nguồn quy tắc duy nhất; `AGENTS.md` chỉ trỏ tới nó. `CLAUDE.md` và `ARCHITECTURE.md` chỉ sửa khi user giao hoặc quy tắc/kiến trúc thật sự đổi.
- Mọi lệnh, đường dẫn, tên biến env trong tài liệu phải có thật trong repo; chỉ ghi tên biến, không ghi giá trị. Link và anchor phải trỏ đúng.

### Bảo mật
- Không in, không commit secret: token, password, OTP, JWT, link khách, giá trị env, keystore, `google-services.json`, `DATABASE_URL`. Trong log và báo cáo chỉ ghi "present" hoặc "redacted".

### Done và báo cáo
- KHÔNG commit hoặc báo done khi còn file test tạm hay rác: đây là dự án enterprise, mọi thứ phải sạch.
- Done bẩn: chức năng đúng, qua test, đúng convention, nhưng còn worktree, instance hoặc file tạm. Báo user, chờ chốt.
- BẮT BUỘC chuyển sang trạng thái commit sạch trước mỗi commit, sau khi user chốt done bẩn: xóa file test tạm, script, log, ảnh chụp, code debug và thay đổi ngoài phạm vi; rà toàn bộ diff của branch; `git status` chỉ còn đúng các thay đổi sẽ commit. Chưa sạch thì không commit.
- Done sạch: PR merge xong thì dọn worktree, branch local và remote, dev instance, file tạm ngoài repo; `git status` sạch, không còn rác.
- Giải thích ngắn gọn, dễ hiểu, ưu tiên dùng ASCII art.
- Báo cáo ngắn, có bằng chứng (link PR/commit, số test pass, lệnh đã chạy), nói rõ phần chưa làm hoặc thất bại. ETA ghi bằng giờ Việt Nam lúc user nhận được kết quả.

<!-- penpot-ai-kit:begin -->
# Penpot AI Kit — project operating rules
Penpot skills are installed as native, self-contained Codex skills in this project's .agents/skills directory.

Before ANY Penpot design work:
1. Read /home/phamdinhlam/.penpot-ai-kit/AGENTS.md and follow it.
2. Your FIRST Penpot tool call each session is `high_level_overview` (no arguments).
3. Let the request trigger the matching penpot-* skill; use penpot-router when it spans several skills.

Use this project's existing .codex/config.toml for the Penpot MCP connection. Preserve its configuration; never print or commit authentication tokens.
<!-- penpot-ai-kit:end -->
