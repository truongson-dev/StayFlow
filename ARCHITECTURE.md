# Kiến trúc StayFlow

Backend hiện tại nằm trong `backend`, dùng Kotlin, Java 21, Spring Boot, Maven,
JPA và PostgreSQL. Một backend triển khai các bounded context theo Clean Architecture
DDD. REST là giao diện ngoài; nghiệp vụ nằm trong domain/application thuần Kotlin.
Frontend hiện tại ở `frontend/`: WXT extension cho lễ tân và Expo/React Native Android
cho nhân viên, Next.js Guest PWA (`frontend/app/pwa`) và Console Owner/Agency/Admin
(`frontend/app/console`), dùng chung headless packages và Tamagui `@di/ui`. Xem [frontend conventions](frontend/README.md).

## Domain ownership

| Context | Sở hữu | Contract cung cấp cho context khác |
| --- | --- | --- |
| Authentication | Credential policy Owner/Staff/Agency/Admin, login identity (một email = một mật khẩu, một OTP, nhiều vai trò Owner/Staff/Agency; tạo tài khoản cho email đã có identity thì gắn vào identity đó và giữ mật khẩu hiện có; Admin tách riêng), OTP và refresh session độc lập với ca làm việc, xác thực Guest | Identity/actor context, action OTP, tạo credential và thu hồi session qua internal usecase |
| Authorization | Tenant grants/delegation và platform Admin/Agency permission catalog, direct grants, shared templates, revision và lịch sử | Quyết định quyền, snapshot hiện tại, preview/initialize quyền khi tạo Staff |
| Agency | Agency organizations/contact/lifecycle, personal accounts, organization-managed membership/assignments, no password storage (the credential lives in Authentication's `auth_agency_credentials`) | Internal personal identity/credential access for Authentication; organization directory and contacts for Support; active member contexts for notification delivery |
| Subscription | Versioned BASE/FEATURE/CAPACITY/COMBO catalog, server-quoted scoped self-selection, aggregate capacity of the Owner's one subscription, the once-per-Owner 30-day trial (`OwnerTrial`) and Admin-only company/Agency payment QR configuration; no bank payment processing | Catalog and scoped QR CRUD APIs, independent of guest Billing/Finance; `ReadPropertyEntitlementsUseCase` (the features a hotel's plan covers) for Analytics, Authorization, Booking, Communication, Einvoice, Guest, Inventory, Notification, Staff, Support and Task; `EnforceSubscriptionCapacityUseCase` and `CoverNewPropertyUseCase` for Property and Staff (không actor, caller giữ transaction ghi) |
| Support | Hotel support tickets and Agency tickets to Admin, messages, attachments, first-handler routing by the hotel's Agency and handling party; public free-trial requests claimed by Agencies | Ticket, inbox and trial-request APIs |
| Staff | Profile `accommodation_staffs`, `staff_work_shifts`, `staff_activities` | Profile context, mở/đọc/đóng ca và append activity nội bộ |
| Property | Accommodation và lifecycle, Floor, RoomType, RoomStatus, Room; lịch sử kích hoạt phòng `room_active_periods` và mốc có dữ liệu `room_capacity_history_coverage`; giai đoạn phòng ngừng bán `room_out_of_order_periods` (mở khi phòng vào `MAINTENANCE`, đóng khi rời); ownership và invariant tài nguyên | Accommodation/Room context; `MarkRoomReadyUseCase` cho Task khi task dọn sau checkout hoàn thành; `ReadRoomOutOfOrderFactsUseCase` cho Reporting |
| Guest | Hồ sơ `guests`, dữ liệu thống kê/liên kết `guest_common`, dữ liệu AES-256-GCM `guest_sensitive`, nhóm `guest_checkin_groups` | Nhận khai báo hoàn chỉnh; đọc nhóm, gán người vào reservation và xóa sensitive qua public use case; chuyển mã quét bằng SSE |
| Task | Request lifecycle, routing/claim/assignment, SLA và uploaded evidence | Read-only chat participant/notification delivery policy context; internal task creation contract; `WithdrawTaskUseCase` cho Inventory khi lễ tân hủy đơn của khách; `MoveStayTasksUseCase` cho Booking khi đổi phòng (B39: task còn mở của lượt ở theo khách sang phòng mới, không actor, tham gia transaction của caller); `WithdrawStayTasksUseCase` cho Booking khi lưu trú kết thúc, một đường duy nhất cho checkout và đảo check-in (yêu cầu còn mở của khách bị rút, task kiểm phòng bị thu hồi; actor là lễ tân đảo check-in, không actor khi checkout; tham gia transaction của caller) |
| Communication | Channel/message/media, channel membership và voice sessions | Ensure/archive task chat; read-only channel-message delivery policy |
| Notification | Inbox/read state, FCM devices và delivery cho Staff và Owner; inbox Console của Admin (không push) | Enqueue/cancel task notifications (cancel cũng resolve các offer `TASK_AVAILABLE`/`TASK_REMINDER`/`TASK_ESCALATED` của task cho cả pool); enqueue channel-message notifications; enqueue process notifications (điểm nghẽn) |
| Configuration | Business policy và system flag theo accommodation; catalog `task.sla`, `task.sla.reminder_enabled` và policy PMS | `ReadTaskSlaConfigurationUseCase` trả snapshot SLA và flag hiệu lực cho Task; `ReadPmsPoliciesUseCase` trả policy PMS hiệu lực |
| Pricing | Giá hạng phòng, giá mùa, voucher và lượt dùng voucher; engine công thức thuần | `QuoteStayUseCase`, `RedeemVoucherUseCase`, `ReleaseVoucherUseCase`, `QuoteEarlyCheckInUseCase`, `QuoteLateCheckOutUseCase` cho Booking (không actor, cùng transaction) |
| Finance | Ca thu ngân `cash_shifts`, sổ quỹ chỉ ghi thêm `cash_entries`, công nợ AR/AP `debts` và `debt_settlements` | `RecordCashEntryUseCase`, `ReadCashEntryByIdempotencyKeyUseCase`, `ReverseOwnedCashEntryUseCase`, `OpenPayableUseCase`, `VoidPayableUseCase`, `OpenReceivableUseCase` và `CreditReceivableUseCase` cho Billing (mở/giảm công nợ phải thu của payment ghi công nợ, không ghi sổ quỹ), `SearchReceivablePartiesUseCase` cho Billing (bên nợ đã biết tìm theo tên, không actor; Billing tự quyết ai xem số tiền), `ReadCashFactsUseCase`, `ReadDebtFactsUseCase`, `ReadSupplierPayablesUseCase`, `ReadReceivablePartiesUseCase` cho Einvoice (tên con nợ hiện tại của công nợ phải thu) (không actor, tham gia transaction của caller) |
| Billing | Folio cho tài khoản lưu trú `folios` (optional Booking), `folio_reservations` (phòng nào, loại tiền nào nằm ở folio nào), sổ chuyển tiền giữa folio `folio_transfers`, dòng phí `folio_charges`, doanh thu dịch vụ và điều chỉnh chỉ ghi thêm `billing_service_revenue_entries`, thanh toán/hoàn tiền `payments` (số dư luôn tính từ các dòng) | `OpenFolioUseCase`, `ReplaceRoomChargesUseCase`, `PostChargeUseCase`, `UpdateServiceChargeUseCase`, `ReadFolioBalanceUseCase`, `CloseFolioUseCase`, `CancelFolioUseCase`, `ReadFolioLinesUseCase`, `ReadPostedRevenueFactsUseCase`, `OpenReservationFolioUseCase`, `CheckReservationSettlementUseCase`, `FinishReservationFolioUseCase` (không actor, tham gia transaction của caller); `WaiveFeesUseCase` (miễn phí no-show/hủy, ghi actor đã được Booking kiểm quyền); `ReinstateFolioUseCase` (gỡ phí no-show, mở lại folio và trả phần chưa thu của công nợ do closure mở về folio khi Booking khôi phục đặt phòng; với `bookingRoomId` chỉ gỡ phí no-show của phòng đó và cắt phần miễn phí vượt số phí còn lại) |
| Booking | Đặt phòng `bookings`, dòng phòng/lượt ở `reservations` (Booking optional khi walk-in), lịch sử cửa sổ lưu trú `reservation_stay_history`, lịch sử `booking_history` (không dữ liệu cá nhân); phòng trống, tape chart, walk-in; job hết hạn giữ chỗ và no-show; hủy và no-show giữ tiền đã trả, không thu thêm | `ReadBookingForBillingUseCase` (trạng thái và mã booking), `ReadReservationBookingUseCase` (booking của một lượt ở; Task đọc booker để hiện tên khách cho nhân viên), `ReadOccupancyFactsUseCase` (số liệu công suất theo ngày kinh doanh), `ReadStayRevenueFactsUseCase` (tiền phòng theo từng đêm lưu trú cho doanh thu dồn tích), `ReadBookingRoomNightsUseCase` (các đêm đã định giá của từng phòng trong booking, kèm hạng phòng và số phòng, để hóa đơn điện tử in tiền phòng theo đêm), `ReadGuestBookingReferencesUseCase` cho Guest (booking còn mở/đã đóng của hồ sơ khách khi lưu giữ dữ liệu), không actor, tham gia transaction của caller |
| Inventory | Nhà cung cấp `suppliers`, kho FRONT `catalog_items` (bán cho khách), kho INTERNAL `internal_items` (vật tư nội bộ), chứng từ kho `inventory_documents`, sổ biến động chỉ ghi thêm `inventory_movements`, đơn dịch vụ `service_orders`, doanh thu bán dịch vụ và điều chỉnh chỉ ghi thêm `inventory_service_sale_entries` | `ReadStockFactsUseCase`, `ReadServiceSalesFactsUseCase` cho Reporting; `DeliverGuestOrderUseCase`, `CancelGuestOrderUseCase` cho Task khi task giao đơn của khách hoàn thành hoặc bị khách hủy; `ReadPendingGuestCashUseCase`, `ReadOpenBookingOrdersUseCase` cho Booking khi trả phòng, `ReadServiceAccountReadinessUseCase` cho Billing khi đóng tài khoản chung/riêng (không actor, tham gia transaction của caller) |
| Einvoice | Hóa đơn điện tử `einvoices` một hóa đơn cho mỗi Folio (optional Booking), `einvoice_lines`, queue lưu trú bền vững, nhật ký gọi MISA `einvoice_provider_attempts` và kết nối MISA trong `integration_configs` | `CreateCheckoutDraftUseCase` cho Booking sau khi checkout commit (transaction riêng, idempotent); `QueueReservationCheckoutDraftUseCase` ghi queue cùng transaction trả phòng, `ProcessReservationCheckoutDraftsUseCase` xử lý một hóa đơn cho mỗi Folio; `ReconcileDueEinvoicesUseCase` cho job đối soát |
| Reporting | Không có bảng: dashboard, 12 báo cáo, xuất xlsx và night audit chỉ đọc (contract 08) | `ListReportsUseCase`, `ReadDashboardUseCase`, `RunReportUseCase` cho Chatbot (công cụ chỉ đọc, Reporting vẫn kiểm quyền); gọi fact port chỉ đọc của Billing, Booking, Finance, Inventory, Pricing, Einvoice, Task, Property, Guest, Staff |
| Data import | Không có bảng: nhập hàng loạt tầng, hạng phòng, phòng, mặt hàng và nhà cung cấp từ xlsx cho khách sạn PMS native | Không cung cấp port; chỉ gọi use case công khai của Property (`ListCatalogUseCase`, `UpsertFloorUseCase`, `UpsertRoomTypeUseCase`, `UpsertRoomUseCase`), Pricing (`ListRoomTypeRatesUseCase`, `UpdateRoomTypeRateUseCase`), Inventory (catalog item và supplier), Authentication và Authorization |
| Analytics | `bpmn_processes` (định nghĩa BPMN theo id+version), `diflow_outbox` (event log BPMN bền vững và hàng đợi gửi DiFlow) và `process_case_client_steps` (số bước màn hình đã áp dụng, để gửi lại không ghi hai lần) | API mở case yêu cầu dịch vụ của khách; API mở case và báo bước (`/process-cases`, `/process-cases/{caseId}/steps`) đi qua đồ thị quy trình đọc từ XML và bộ đi token ở domain, `ApplyProcessStepsUseCase` cho context khác báo sự kiện máy chủ trong transaction nghiệp vụ của họ; API bản đồ quy trình (bản vẽ BPMN + điểm nghẽn + luồng live SSE) cho Owner và quản lý; `RecordGuestServiceRequestProgressUseCase` được Task gọi trong transaction nghiệp vụ; API nội bộ đọc định nghĩa BPMN cho DiFlow; API nội bộ nhận cảnh báo điểm nghẽn từ DiFlow |
| Audit | `hotel_audit_events` và `hotel_audit_event_links`: lịch sử nghiệp vụ theo cơ sở, chỉ ghi thêm, dành cho Owner và nhân viên được cấp `audit.event.read` (xem [Hotel business audit](#hotel-business-audit)) | `RecordAuditEventUseCase` cho Authorization, Billing, Booking, Communication, Configuration, Einvoice, Finance, Guest, Inventory, Pricing, Property, Staff và Task (ghi trong transaction của caller, `MANDATORY`); `ReadAuditUseCase` cho Chatbot (công cụ chỉ đọc); gọi Authentication (`ReadCurrentIdentityUseCase`, `ReadActorContextUseCase`) và Authorization (`AuthorizeActionUseCase`) |
| Chatbot | `chatbot_conversations`, `chatbot_messages`, `chatbot_references`, `chatbot_requests`, `chatbot_private_bindings`, `chatbot_token_calls`: hội thoại trợ lý AI (nội dung mã hóa), hạn mức token theo tháng và tài liệu hướng dẫn nội bộ; mọi công cụ chỉ đọc, không ghi nghiệp vụ | `ChatUseCase` cho Controller của chính nó; không cung cấp port cho context khác; gọi use case chỉ đọc của Analytics, Audit, Authentication, Authorization, Billing, Booking, Einvoice, Finance, Guest, Inventory, Pricing, Property, Reporting, Staff và Task qua `adapter/outbound/crosscontext`; client LLM là `shared/infrastructure/openrouter` |
| PMS automation | `pmsautomation_recipes` (công thức điều hướng đã xác nhận) và `pmsautomation_navigation_*` (lượt chạy, đồ thị màn hình, quyết định, chuyển màn hình): chỉ điều hướng tới màn hình đích của PMS ngoài, không đọc hay đẩy dữ liệu PMS | API điều hướng và công thức cho Extension; `ReadConfirmedRecipeUseCase` cho Property (khách sạn đã có công thức xác nhận); `PurgeNavigationHistoryUseCase` cho job dọn lịch sử của chính nó; gọi Authentication, Authorization và Property (`ReadAccommodationPmsModeUseCase`); client LLM là `shared/infrastructure/openrouter` |

Staff profile, ca làm, activity và luồng booking/check-in/checkout đã có implementation.
Các capability khác vẫn cần kiểm tra use case thực tế, không suy ra từ bảng trong ERD. PMS synchronization và đối soát dữ liệu thuộc Property. Context `pmsautomation` sở hữu UI graph có hướng, cache action/CSS selector đã kiểm chứng (ref chỉ ràng buộc observation hiện tại), giới hạn phiên và lời gọi Jev/LLM. Browser/DOM engine chạy trong Extension; vòng điều hướng, RAM, adapt context và recovery thuần nằm ở feature `sync-pms/navigation`. Phần này chỉ tìm tới màn hình đích; không có profile DOM theo hãng PMS nào đọc dữ liệu hay đẩy vào ingestion của Property. Authentication sở hữu credential cục bộ, tách `auth_staff_credentials` khỏi Staff profile; không áp dụng giả định issuer
DiSA/DiP của kiến trúc legacy.

Login identity locking belongs to Authentication: callers acquire all old/new and actor/target email
advisory keys in database key order, then identity rows by id, then organization/profile and dependent rows.
`LockLoginIdentitiesUseCase` joins the caller transaction; Staff/Agency/Property adapters prepare the complete
set before business locks. If a subject moves while waiting, the application result is `STATE_CHANGED`;
consumer adapters abort with their existing conflict code and require a reload. Repository locking returns a typed
`LoginIdentityLock` outcome, never a stale-state exception. A single-subject locking read returns no verified
identity/context if the link moved; callers use their existing authentication/access-denial contract. It never
follows the new link with a late lock. This also applies to sign-in, refresh and every cross-context actor read.
PostgreSQL hotel email triggers enforce this protocol; see the database migration conventions in [backend/README.md](backend/README.md#database-migrations) for direct SQL writes.

## Một convention duy nhất

| Layer | Trách nhiệm |
| --- | --- |
| `domain/model`, `domain/service`, `domain/exception` | Aggregate, value object, invariant, policy và lỗi nghiệp vụ |
| `domain/port/outbound` | Repository contract thuộc domain |
| `application/port/inbound` | Use case interface, nhận command/query và trả application result |
| `application/port/outbound` | Transaction và external port do context sử dụng sở hữu |
| `application/service`, `application/command`, `application/query`, `application/result` | Điều phối use case và các kiểu dữ liệu application |
| `adapter/inbound/web` | Controller, HTTP request/response DTO, mapper, exception handler |
| `adapter/inbound/scheduling` | Scheduler gọi inbound use case |
| `adapter/outbound/crosscontext` | Gọi public use case context khác và chuyển input/output/lỗi thành dữ liệu local |
| `adapter/outbound/persistence` | Repository adapter, Spring Data, persistence mapper và JPA entity trong `entity` |
| `adapter/outbound/transaction` và các outbound adapter khác | Implementation transaction, security, email và provider |
| `infrastructure/config` | Wiring và cấu hình chỉ dùng type local |
| `shared/infrastructure/openrouter` | Client OpenRouter kỹ thuật dùng chung: cấu hình kết nối, chat/System One transport, model reasoning và usage; không import bounded context hoặc chứa prompt/quy tắc nghiệp vụ. Chỉ outbound adapter và infrastructure config được sử dụng. |
| `shared/infrastructure/mail` | Cơ chế gửi mail kỹ thuật dùng chung: `AfterCommitMailer` xếp mail vào hàng đợi đến sau khi transaction commit (rollback không gửi gì), thử lại có giới hạn trên worker thread, một người nhận lỗi không chặn người khác, log không chứa địa chỉ; cùng `MailNotices`, `MailLayout`, `MailSettings`. Không chứa quy tắc nghiệp vụ hay import bounded context; chỉ outbound adapter và infrastructure config được sử dụng. Nội dung từng thư và người nhận thuộc context sở hữu sự kiện. |
| `shared/infrastructure/metrics` | Cơ chế đo vận hành kỹ thuật dùng chung cho Prometheus (cổng quản trị 8081): `OperationalMetrics` (counter sự kiện, ghi sau commit, không bao giờ ném lỗi vào luồng được quan sát), `RequestActivity` + `RequestActivityFilter` (người dùng online và hoạt động theo cơ sở, chỉ từ principal đã xác thực; ánh xạ principal sang vai trò/cơ sở nằm ở `shared/bootstrap/config` vì package này không được biết kiểu của Authentication), `MetricsSnapshot` + `MetricsSnapshotScheduler` (gauge cần database được làm mới ngoài đường scrape, có timeout query), tag `client` từ `X-StayFlow-Client` và bộ đếm 5xx. `ClientErrorTelemetryController` (`POST /api/telemetry/client-errors`) nằm ở đây vì nó không thuộc bounded context nào: chỉ đếm lỗi do frontend tự báo, không lưu, không log, không gọi use case của context nào, và phải mở công khai để app chưa đăng nhập vẫn báo được (token hết hạn trên route này được coi là ẩn danh, xem `IdentityAccessTokenFilter`). Domain/application của context không import Micrometer: chúng gọi một port của mình (`BookingStayCounter`, `ChatMessageCounter`, `PushDeliveryCounter`, `VoiceWakeCounter`), adapter `adapter/outbound/metrics` của context mới gọi `OperationalMetrics`; gauge đọc database của context (`TaskMetrics`, `VoiceRoomMetrics`) cũng là adapter của chính context đó và đăng ký làm `MetricsSnapshotSource`. Không chứa quy tắc nghiệp vụ; chỉ outbound adapter, infrastructure config và bootstrap được sử dụng. |
| `shared/bootstrap/config` | Composition root của ứng dụng: nối dependency xuyên context, cấu hình HTTP security, handler lỗi API dự phòng, `@EnableScheduling` duy nhất, scheduler chung và `Clock` duy nhất (development và staging được lùi giờ, xem `DevelopmentClockGuard`) |

Domain/application không import Spring, JPA, HTTP hoặc serialization framework.
Controller gọi use case, không gọi repository. Domain model không thoát qua API
HTTP. Không dùng JPA relation để truy cập aggregate thuộc domain khác.

## Giao tiếp cross-domain

```mermaid
flowchart LR
    W[A Controller] --> I[A Inbound Use Case]
    I --> U[A Application Service]
    U --> D[A Domain]
    U --> P[A Local Outbound Port]
    P --> C[A Consumer Adapter]
    C --> B[B Public Inbound Use Case]
    B --> BS[B Application Service]
    BS --> BD[B Domain]
```

Adapter thuộc bên gọi A. Service A dùng kiểu dữ liệu và contract local; chỉ
`A.adapter.outbound.crosscontext` import public application use case/command/query/result
của B, gọi B rồi chuyển kết quả về A. Adapter không gọi trực tiếp service implementation,
repository, entity hoặc domain model của B. Thay đổi contract B được hấp thụ tại
adapter A.

Spring constructor wiring xuyên domain nằm trong `shared/bootstrap/config`, package
`com.diid.stayflow.shared.bootstrap.config`. `shared/bootstrap` là phần khởi tạo
ứng dụng, không phải bounded context hay shared kernel. Nó chỉ tạo/nối dependency,
cấu hình HTTP security, handler lỗi API dự phòng (lỗi framework và lỗi không bắt, xếp sau
mọi handler của context), bật scheduling (nơi duy nhất có `@EnableScheduling`) và scheduler chung
`taskScheduler`; không thực thi use case, map dữ liệu hoặc chứa business logic. Domain model, policy và port
nghiệp vụ vẫn thuộc context sở hữu. Wiring trong `infrastructure/config` của từng context dùng type local và client kỹ thuật `shared/infrastructure/openrouter`; client này không phụ thuộc ngược vào context. Quyền truy cập, prompt, quota và context budget vẫn thuộc domain sử dụng.
Job phải chờ hệ thống ngoài chạy trên scheduler riêng do `infrastructure/config` của context đó sở hữu
(`einvoiceRuntimeScheduler` cho MISA, `notificationRuntimeScheduler`, `communicationRuntimeScheduler`,
`analyticRuntimeScheduler`), để một nhà cung cấp chậm không làm trễ hết ca, SLA task hay job dọn dữ liệu.

```text
com/diid/stayflow/
├── <context>/
│   ├── domain/port/outbound/          # Repository contract
│   ├── application/port/inbound/     # Public use case
│   ├── application/port/outbound/    # Transaction và external port local
│   ├── application/service/          # Điều phối nghiệp vụ
│   ├── adapter/inbound/web/          # HTTP controller, DTO, mapper
│   ├── adapter/inbound/scheduling/   # Scheduler gọi use case
│   ├── adapter/outbound/crosscontext/ # Gọi và map contract của context khác
│   ├── adapter/outbound/persistence/ # Repository, mapper, entity
│   ├── adapter/outbound/transaction/ # Transaction implementation
│   └── infrastructure/config/        # Wiring chỉ dùng type local
└── shared/bootstrap/config/          # Ghép ứng dụng, HTTP security, lỗi API dự phòng, scheduler chung
```

Ví dụ Property đọc actor qua adapter Authentication, hỏi quyền qua adapter Authorization,
rồi kiểm tra invariant của Property. Authorization đọc ownership qua adapter Property,
đọc active/scope actor qua adapter Authentication. Các use case đọc context nội bộ
không gọi ngược Authorization nên không tạo vòng kiểm tra quyền. Authentication `/me`
đọc snapshot quyền qua adapter Authorization, không đọc bảng grant trực tiếp; tên hiển thị của
chính người gọi (`name`) lấy từ profile Staff qua port công khai của Staff, từ tài khoản Owner/Admin
của Authentication, Agency lấy tên cá nhân từ hồ sơ Agency account; Guest nhận `null`.

Booking sở hữu cả đặt phòng và reservation; check-in/checkout gọi service nội bộ cùng context. Booking quản lý nguồn thương mại trước khi đến; Reservation bắt buộc cho lượt ở thực tế. Native walk-in không tạo Booking giả. Billing sở hữu Folio, tiền cọc có thể còn liên kết Booking; một booking bắt đầu với một folio và đoàn chọn một trong ba cách trả tại lần check-in đầu tiên.
Khách sạn dùng PMS ngoài (T11) dùng cùng màn hình và endpoint quầy với native nhưng không dính tiền. Native hay ngoài chỉ
quyết ở backend: `BookingAccommodation.native` (`pms_profile_id` = `StayFlow` là native, `EXTERNAL` là PMS ngoài). `BookingAccess.requireDesk` mở thao
tác quầy (nhận phòng `POST /reservations/walk-in`, danh sách/chi tiết lượt ở, checkout, chat checkout, yêu cầu trả phòng của
khách) cho cả hai chế độ; `requireFolio` chặn ghi thương mại của lượt ở có giá bằng `BOOKING_PMS_MODE_EXTERNAL`. Mỗi lượt ở
lưu loại của nó lúc tạo trong `reservations.stay_kind` (`StayKind`: `BOOKING`, `WALK_IN`, `EXTERNAL`, `GUEST_QR`), không bao giờ
suy từ hình dạng dòng hay chế độ PMS hiện tại; DB khóa bằng CHECK + trigger. Trạng thái lượt ở không booking chỉ có một nguồn:
`IN_HOUSE` đến khi checkout hoàn tất thì `CHECKED_OUT`. Lượt `EXTERNAL` chỉ ghi phòng + khách + QR, không giá, folio, phụ phí
hay gói giá; bất kỳ điều khoản tiền nào (`ratePlan`, `sharedFolioId`, `applyEarlySurcharge: true`, `extras`, `reviewNote`,
`applyLateSurcharge`) trả `409 RESERVATION_PMS_EXTERNAL_NO_FOLIO`, Pricing trả `409 PRICING_PMS_MODE_EXTERNAL`. Context quầy
cho UI biết cần hiển thị gì (`arrivalRatePlans` rỗng = không hỏi gói giá, `arrivalRoomStatuses` có thể gồm OCCUPIED); hai
trường là tùy chọn để client cũ vẫn chạy. Lượt `EXTERNAL` không tự hết hạn, không gia hạn/đổi phòng/đóng trực tiếp; nó kết
thúc khi quầy checkout hoặc khi PMS báo DIRTY (lượt PMS báo OCCUPIED trước khi quầy nhận được gắn vào lượt quầy nhận sau; DIRTY
kết thúc mọi lượt còn ở trong phòng). Chỉ `GUEST_QR` kết thúc theo hạn.
Chuyển native → PMS ngoài (T11b) bị chặn khi StayFlow còn giữ việc chưa xong: Property hỏi Booking (`ReadPricedStaysUseCase`,
`ReadStayReferencesUseCase` cho mã booking/lưu trú), Billing (`ReadOpenFoliosUseCase`), Finance (`ReadOpenCashShiftUseCase`,
`ReadDebtFactsUseCase`) qua adapter cross-context, domain `NativePmsHolds` quyết (gồm booking chưa đến dù không có tiền, mọi
folio còn số dư khác 0, kể cả booking đã hủy, no-show, đã checkout), lỗi `409 PROPERTY_PMS_NATIVE_MONEY_OPEN` kèm số lượng
từng loại đang chặn (`params` chỉ chứa số, không chứa danh sách). Danh sách chi tiết từng mục (kèm id để mở) đọc qua
`GET /api/property/accommodations/{id}/pms-profile/holds`, cùng guard và cùng `NativePmsHolds` với việc chuyển. PMS ngoài →
native luôn được phép.
Booking sở hữu đăng ký/đóng lưu trú, kiểm tra trùng khoảng thời gian và job kích hoạt
occupancy theo starts_at. Inbound scheduling chỉ gọi use case; application chọn batch tối đa
100, khóa/recheck từng lượt ở trong transaction riêng. Outbound port của Booking gọi
use case nội bộ Property qua cross-context adapter; Property sở hữu đổi READY sang OCCUPIED hoặc xác nhận phòng đã OCCUPIED.
Dấu occupancy_applied_at thuộc Booking, ghi nhận occupancy từ app hoặc PMS và ngăn áp dụng lại.
DIRTY/MAINTENANCE giữ nguyên để thử lại khi kích hoạt occupancy.

Booking/application điều phối checkout qua `ReservationCheckout`: kết thúc thủ công
hoặc scheduler `FinalizeDueReservationsUseCase` khóa accommodation → room → reservation,
đánh dấu phòng DIRTY qua inbound use case Property, rồi tạo/broadcast task dọn qua inbound
use case Task. `checkout_finalized_at` commit cùng phòng, task/history và Notification;
lỗi rollback toàn bộ, các lần gọi lại không tạo trùng: Task cấp đúng một task dọn cho mỗi đợt phòng bẩn
(`status_generation` của phòng), nên checkout tại quầy và báo DIRTY của PMS, theo thứ tự nào hay lặp lại, dùng chung task. Scheduler mỗi 10 giây xử lý tối đa
100 lượt trong các transaction riêng, dùng cursor xoay để lượt lỗi không chặn các lượt sau.
Reservation chưa áp dụng occupancy không phát sinh dọn; lượt cũ không làm bẩn phòng
đã có lượt occupancy mới hơn. Hoàn thành task dọn (`checkout_finalized`) thì Task gọi
`MarkRoomReadyUseCase` của Property qua port `TaskRooms` trong cùng transaction: chỉ phòng DIRTY
của cơ sở native (StayFlow PMS) chuyển READY; MAINTENANCE giữ nguyên, PMS ngoài vẫn là nguồn trạng thái phòng.

Property sở hữu `accommodations.time_zone` (IANA, mặc định `Asia/Ho_Chi_Minh`) và
`accommodations.pms_profile_id` (NOT NULL, mặc định `StayFlow`, CHECK đúng hai giá trị: `StayFlow` và `EXTERNAL`; không còn danh mục profile theo hãng PMS). `StayFlow` là chế độ native: Property từ chối mọi ghi sync PMS
ngoài (`PROPERTY_PMS_MODE_NATIVE`); `EXTERNAL` là PMS ngoài. Booking, billing, finance, inventory, einvoice đọc cổng chế độ PMS
và múi giờ qua `ReadAccommodationPmsModeUseCase`; booking đọc phòng qua
`ReadRoomAvailabilityFactsUseCase`, pricing đọc hạng phòng qua `ReadRoomTypeFactsUseCase`. Ba use case
này là system read, không actor, chạy trong transaction của bên gọi và luôn lọc theo accommodation.

Property PMS onboarding/realtime khóa và đọc lại phòng trước khi so sánh. Nhập danh mục phòng
(onboarding) không bao giờ đổi trạng thái của phòng đã có; phòng mới lấy trạng thái gửi kèm, không có thì DIRTY.
Chỉ đồng bộ trạng thái (realtime) chuyển trạng thái; chuyển
thật OCCUPIED → DIRTY mới gọi local port `PropertyPmsCheckout`, qua adapter sang
`FinalizePmsCheckoutUseCase` của Booking, trong cùng transaction. PMS là bằng chứng
occupancy kể cả không có reservation cục bộ: đóng các lượt đã đến giờ nhận còn chưa
finalize (không chạm booking tương lai), tạo một task dọn, không ghi lại trạng thái phòng.
Đồng bộ lại DIRTY không gọi use case. Đây là lời gọi đồng bộ nội bộ, không có broker/event bus.
Booking native gọi `RegisterBookingStayUseCase`/`ExtendBookingStayUseCase`/`CloseBookingStayUseCase`
(không kiểm quyền, không ghi activity, JOIN transaction của Booking); logic dùng chung
`ReservationStays` với API nhân viên. Mã lưu trú được pre-check dưới khóa accommodation nên
không cần retry `REQUIRES_NEW`. Task cung cấp `CreateCheckoutInspectionTaskUseCase` (cùng
`CheckoutTaskIssuer` với task dọn, idempotent theo reservation + origin) và
`ReadTaskOutcomesUseCase` (lọc theo accommodation).
Các cổng kiểm tra booking hold và quyền sở hữu reservation được nối bằng service nội bộ Booking, không còn adapter giữa hai context. Scheduler checkout bỏ qua
lượt ở do booking tạo (chỉ finalize của booking đóng, B4). API nhân viên tạo/đổi hạn lượt ở QR lấy
advisory lock phòng của Booking trước khóa accommodation (cùng thứ tự với check-in) rồi từ chối khi
booking còn giữ phòng hoặc hạng phòng, ở mọi chế độ PMS (B3).
Task nội bộ cho checkout vẫn ghi được khi cơ sở bị suspend; pool thông báo khi đó rỗng.
API tạo task bên ngoài vẫn giữ kiểm tra active như trước.

Baseline bất biến `V0_0_0` chứa `reservations.checkout_finalized_at` và partial index phục vụ job.
Seed dev không tạo lượt lưu trú nào nên job khởi động không có task dọn để replay.
Flyway chạy chuỗi `V0_0_0__create_schema_and_seed_reference_data.sql` →
`V0_1_0__add_native_pms_and_unify_booking_guests.sql` → `V0_1_1__add_booking_no_show_fees.sql` →
`V0_1_2__index_guest_profile_stay_links.sql` → `V0_1_3__allow_guest_qr_ready_notifications.sql`.
DB mới chạy cả năm; DB đã có lịch sử hợp lệ chỉ chạy các migration tăng dần còn thiếu
(`0.1.0`, `0.1.1`, `0.1.2`, `0.1.3`) sau khi validate baseline cũ.
Không sửa/đổi tên migration đã áp dụng; version app không quyết định version của các
migration cũ. Seed `V0_1_17__seed_dev_test_data.sql` là catalog dev/test riêng, không thuộc Flyway production.
Không dùng maintenance SQL, launcher Java, sửa history/checksum hay reset DB để vượt validation.
Lễ tân đọc, chỉnh expires_at khi cần và lấy credential gồm reservationId, accessToken,
expiresAt, guestUrl. Booking ký Guest ACCESS JWT có subject là reservation ID; Authentication
resolve tenant qua reservation và recheck lượt ở/phòng/cơ sở mỗi lần xác thực. URL chứa
`#access_token=<JWT>`. FE sinh QR từ dữ liệu này; BE không sinh PNG hoặc lưu bảng đổi mã QR.
Đóng lượt ở/hết hạn chặn truy cập dù JWT chưa tới exp ban đầu. Ngược lại (REQ-05), khách còn IN_HOUSE quá giờ
check-out (lượt ở của booking chưa finalize) giữ truy cập tới khi trả phòng thực tế: `ReadReservationAccessUseCase`
trả lease 15 phút gia hạn mỗi lần đọc, JWT của lượt ở dự kiến vẫn dùng được và lễ tân cấp được QR mới; finalize,
no-show, hủy hoặc đảo dòng phòng chấm dứt ngay.

Luồng DAR-80:

```text
Khách nhập người đại diện + thành viên (chỉ ở FE)
  -> Chốt tạo QR -> POST một lần -> group >= 1 người + mã 6 ký tự/tenant
  -> FE sinh QR
Lễ tân nhập mã tại Extension hoặc quét bằng Mobile
  -> Mobile gửi mã -> SSE đến Extension cùng tài khoản và tenant
  -> Xem nhóm -> xác nhận -> chọn người + phòng trong booking
  -> Transaction: kích hoạt reservation + gán guest_common.reservation_id
  -> Credential reservation -> FE sinh QR truy cập dịch vụ
```

Một nhóm có thể chia nhiều reservation; chỉ chuyển USED khi mọi người đã được gán hoặc xóa
sensitive. Không có link nhóm, chấp nhận/từ chối, bảng booking_rooms hoặc booking_occupants.
SSE chỉ chuyển mã/reference, không chứa PII; không có Extension đang kết nối thì Mobile nhận
lỗi rõ ràng để thử lại. Registry realtime dùng bộ nhớ trong một backend instance.
Sensitive được xóa khi checkout, hết hạn reservation hoặc yêu cầu xóa; giữ dữ liệu common
phục vụ liên kết và thống kê. Hướng dẫn nâng cấp và khôi phục: [database migrations](backend/README.md#database-migrations).

## Persistence và transaction

Một PostgreSQL không làm mất ranh giới ownership. Mỗi domain truy cập bảng mình sở hữu;
FK liên domain chỉ bảo đảm toàn vẹn dữ liệu. SQL đọc bảng domain khác cũng phải chuyển
thành use case của domain sở hữu và được gọi qua outbound cross-context adapter.

Quyền thực thi Staff là membership hiện tại, tách khỏi role template và delegation.
Mỗi lần điều chỉnh ghi các tập quyền, tăng revision và append snapshot trước/sau cùng
transaction. Với nhân viên thường, role template chỉ áp dụng khi ghi, không tự thêm lại quyền đã bị thu hồi.
Membership hiện tại có role `manager` là đại diện của Owner trong đúng accommodation đó:
Authorization cấp mọi capability đang active của tenant và miễn ca, kể cả capability không `staff_assignable`.
Bỏ role manager hạ quyền ngay ở lần kiểm tra tiếp theo, không dùng role claim cũ trong token.
Manager vẫn là STAFF trong OTP/session/audit; không nhận ownership, quyền Admin/Agency hoặc tenant khác.
Owner authority xuất phát từ `accommodations.owner_id`; Owner/Guest không có staff grant.

Thao tác nhạy cảm xác minh OTP qua Authentication adapter. Các unit-of-work dùng cùng
transaction REQUIRED: failed attempt được commit trước khi trả lỗi, còn successful
consume rollback nếu business write hoặc history thất bại. Actor, scope và action
context lấy từ backend, không tin digest hoặc actor do client tự khai.

Schema và reference data được quản lý bằng [chuỗi Flyway](backend/src/main/resources/db/migration).
Baseline `V0_0_0` giữ nguyên nội dung đã triển khai; `V0_1_0` bổ sung native PMS và hợp nhất
Booking/Guest; `V0_1_1` thêm trạng thái booking/lượt ở `NO_SHOW`, quyền `booking.booking.waive_fee` và VAT trên folio;
`V0_1_2` thêm quyền `billing.folio.transfer_receivable` (chuyển số dư folio sang công nợ phải thu), payment ghi
công nợ, giá phòng theo từng ngày, chốt ngày kinh doanh của quỹ, giai đoạn phòng ngừng bán và nhãn tiếng Việt
của bản đồ quy trình `Process_GuestServiceRequest` (chỉ thuộc tính `name`); `V0_1_3` cho thông báo `GUEST_QR_READY`
không gắn task và thêm quyền `booking.stay.reverse_check_in` (hủy check-in trong ngày kinh doanh, cho manager và
receptionist); `V0_1_17` đưa `billing.folio.transfer_receivable` vào template receptionist và cấp cho lễ tân đang làm việc.
Catalog sau nâng cấp có tám bảng Authorization, 118 permission và năm template:
manager 110 quyền (mọi quyền `staff_assignable` đang active trừ `analytic.process.replay` và `audit.event.read`),
receptionist 60, housekeeper 22, accountant 51, storekeeper 29; các quyền không `staff_assignable` không cấp riêng cho nhân viên thường.
Owner và membership manager có chúng qua authority của tenant, không ghi thêm vào direct grant.
Quyền tiền, dữ liệu khách và kho cấp theo nhiệm vụ từng role. Staff sử dụng explicit grants
được application cấp, không tự nhận quyền mới chỉ vì role template thay đổi. Ngoại lệ có chủ đích duy nhất là `V0_1_17`, theo
quyết định của owner: Staff `is_active` có role receptionist nhận quyền trên, trừ người mà `authorization_changes` cho thấy
đã từng mất quyền này (trước có, sau không). Mỗi lần cấp tăng revision và ghi `GRANT_PERMISSIONS` với actor `SYSTEM`, id
`migration:V0_1_17`. `SYSTEM` chỉ có trong lịch sử (`AccessChangeActorType`); `AuthorizationActorType` không có giá trị này
nên nó không qua được cổng Authorization. Phạm vi ủy quyền giữ nguyên: delegate mà scope không chứa quyền mới nhận
`DELEGATION_SCOPE_EXCEEDED` khi sửa lễ tân đã có quyền, tức từ chối chứ không nới rộng; prod không có dòng
`authorization_staff_delegations` nào lúc quyết định. Migration không
tạo account hay lịch sử giả, ngoại lệ duy nhất là tenant demo cho Apple review mà `V0_1_3` seed (một Owner, một khách
sạn `stayflow-demo-hotel` với dữ liệu tổng hợp, ghi đúng như use case thật, chỉ chèn khi chưa có). Hai mảng role/permission cũ của Staff chỉ còn cột tương thích.

Kiểm tra production chỉ đọc ngày 2026-09-29 xác nhận history chỉ có `0.0.0`, checksum
`-1362809792`, và baseline trong JAR khớp Git `bd252013^`. Sau đó `0.1.1` và `0.1.2` đã lên production
([trạng thái release](backend/README.md#database-migrations)); `0.1.3` là bản nâng cấp kế tiếp.
Một history khác cần điều tra riêng, không repair checksum hoặc reset dữ liệu.
Trước nâng cấp phải có backup đã kiểm chứng khôi phục, diễn tập trên bản sao cô lập và dừng
mọi application writer/scheduler, kể cả các backend cũ/mới chạy chồng. Sau khi migration
phá huỷ cấu trúc cũ đã commit, rollback image đơn thuần không đủ: phải restore backup DB
cùng app/config cũ. Xem [release boundary](backend/README.md#database-migrations).

Seed dev/test riêng nằm ở `backend/src/main/resources/db/seeds/V0_1_17__seed_dev_test_data.sql` và chỉ
chứa catalog (tài khoản, khách sạn, phòng, giá, nhà cung cấp, mặt hàng); dữ liệu vận hành chỉ sinh qua API
(test tự sắp xếp dữ liệu của mình). Compose development chạy seed sau
migration thành công; staging chỉ nạp cùng catalog vào DB trống (`infrastructure/deployment/staging/up-env.sh`);
production không bao giờ chạy seed này. Dữ liệu vận hành staging cũng chỉ tạo qua API.
DB, media và khoá staging được giữ qua các rc; migration đã lên staging phải đóng băng, bổ sung migration mới.

## Staff, ca làm và activity

Tạo Staff dùng cùng transaction REQUIRED: profile → Authentication credential → Authorization
root revision 1, explicit template grants và history `INITIALIZE_ACCESS`. Staff admin thông thường phải có
`staff.account.create` và delegation phủ toàn bộ quyền được cấp; Owner phải sở hữu cơ sở.
Manager có thể tạo/gán manager và quản lý delegation trong tenant; delegate thường không được
thêm/bỏ role manager dù toàn bộ quyền template nằm trong delegation của họ.
Role `manager` cần action OTP bind payload tạo và template snapshot. Thay quyền/delegation
sau đó vẫn thuộc Authorization và giữ OTP. Suspend giữ profile/history và thu hồi session.

Mọi tài khoản mật khẩu (Staff/Owner/Agency/Admin) đăng nhập bằng mật khẩu rồi OTP email 6 chữ số; không có route sign-in chỉ bằng mật khẩu.
OTP sign-in của nhân viên vận hành trả ticket opaque 5 phút, chưa cấp access/refresh.
Hoàn tất sign-in chọn 4/8/12 giờ hoặc xác nhận tiếp tục ca đang mở, giữ nguyên deadline.
Accountant/storekeeper là nhân viên thường: phải mở ca, không vào pool task. Owner và Staff có role `manager` trong Authorization được miễn ca; permission riêng lẻ
không tạo exemption. Access và refresh của ca bị chặn ngay tại deadline, kể cả scheduler
chưa chạy. Scheduler Staff mỗi 10 giây xử lý tối đa 100 ca đến hạn, từng ca một transaction.
Tăng ca: nhân viên tự cộng 30/60/120 phút vào ca đang chạy (`POST .../work-shifts/current/extend`, không giới hạn số lần),
gửi kèm `expectedEndAt` đang thấy; deadline đã đổi thì 409 `STAFF_SHIFT_STALE`. Mỗi lần ghi activity
`WORK_SHIFT_EXTENDED`. Session hiện tại vẫn hết hạn theo deadline cũ; client refresh trước deadline cũ để nhận deadline mới.

Property/Reservation gọi `StaffActivityAdapter` của chính consumer sau mutation thành công,
trong cùng transaction. Append chỉ đọc context Staff cục bộ, không gọi ngược Auth/Property/
Reservation và không khóa lại profile/ca sau khóa tài nguyên. Owner không bị ghi thành Staff.
Activity ca dùng target `STAFF`, actual shift ID; không có target `STAFF_SHIFT`.

## Blue/green và an toàn khi chạy hai instance

Production chạy hai màu backend trên một PostgreSQL. Sau khi chuyển màu, màu cũ vẫn chạy một lúc trên schema do màu mới
vừa migrate, và job định kỳ của cả hai màu chạy cùng lúc. Ba quy ước giữ điều này an toàn:

- **Migration chỉ mở rộng.** Migration mới không được `DROP`, `RENAME`, đổi kiểu cột, `SET NOT NULL`, thêm cột `NOT NULL`
  không `DEFAULT`, `TRUNCATE`. File đã phát hành bị đóng băng bằng SHA-256. Thu hẹp schema là một release riêng
  `V*__contract_*.sql`, chỉ được xoá thứ khai trong `backend/ci/contract-allowlist.json` cho release trước đó.
  Checker: `backend/ci/migrations.py` (chi tiết trong `backend/ci/README.md`).
- **Job không dùng khoá toàn cục.** Mỗi `@Scheduled` phải tự an toàn khi chạy hai nơi: claim bằng update có điều kiện hoặc
  `SKIP LOCKED`, khoá dòng rồi kiểm lại điều kiện, hoặc chỉ tác động stream của chính instance. `ScheduledJobSafetyTest` ghi
  loại và lý do của từng job; thêm job mới mà chưa phân loại thì test đỏ.
- **Admin chỉ qua mạng riêng.** Tài khoản ADMIN (đăng nhập, OTP, refresh, đặt lại mật khẩu, access token kể cả SSE) chỉ dùng
  được khi request mang marker `X-StayFlow-Edge` do edge riêng thêm vào. Cờ `viaAdminNetwork` đi qua command/query/result của
  Authentication tới `AdminNetworkPolicy`, nên rule nằm ở domain và adapter web chỉ đọc header qua `AdminNetworkFilter`. Context
  khác (Notification) nhận cờ này dưới dạng Boolean qua port của Authentication. Đường dẫn `/api/notification/admin/**`
  trả `404` khi thiếu marker.

Readiness nằm ở cổng management riêng (`/actuator/health/readiness`, có kiểm tra database), edge công khai không route tới.

## Kiểm chứng

Architecture guard test (`backend/src/test/kotlin/com/diid/stayflow/architecture/ArchitectureTest.kt`, ArchUnit)
kiểm domain/application độc lập framework, dependency hướng vào trong, inbound adapter không
truy cập repository và phụ thuộc chéo context chỉ qua consumer adapter và public contract. Domain/application tests kiểm
invariant không cần Spring; integration
tests dùng production Spring Security, Flyway và PostgreSQL riêng. SMTP thật mặc định
tắt; fixtures dùng transport giả. Kết quả build/test cần đọc từ báo cáo chạy hiện tại;
kiến trúc hoặc tài liệu không phải bằng chứng hệ thống đã triển khai production.

Quy ước hiện tại bao phủ cả mười chín context. Đối chiếu source và test hiện tại; các snapshot
lịch sử không thay thế việc kiểm tra dependency và call flow sau mỗi thay đổi.

## Task và Communication

Task gọi Communication để ghi task chat và gọi Notification để ghi thông báo, qua các adapter
của Task trong cùng transaction.

Trả việc và giao lại: người giữ task tự trả (lý do tùy chọn); lễ tân hoặc quản lý (role `receptionist`/`manager` và
`task.task.assign`) lấy lại hoặc giao cho nhân viên khác đang trong ca đủ điều kiện, bắt buộc lý do (≤500 ký tự).
Task về pool `broadcasted` nếu còn trong cửa sổ tự nhận, ngược lại về `escalated_to_reception` (giữ `escalatedAt` cũ);
`createdAt`/`remindedAt` không đổi nên SLA tiếp tục tính từ lúc tạo. Không thêm status. Activity `release`
(`fromStaffId`, `trigger` `self|dispatcher|shift_ending|shift_ended`, `reason`?) và `reassign` (`fromStaffId`,
`toStaffId`, `reason`). Người điều phối đang trong ca (lễ tân và quản lý có `task.task.assign`, `TaskAccess.dispatchers`)
nhận `TASK_ESCALATED` và `TASK_RELEASED` (trừ khi chính họ trả) và assign được như reassign (REQ-06); quản lý không mở ca
không nằm trong nhóm này, như mọi pool task. Khi người giữ hoàn tất task, các thông báo cũ được resolve rồi nhóm điều phối
(trừ chính người hoàn tất) nhận `TASK_COMPLETED`; SSE sau commit làm mới inbox và cache task của Extension ngay, polling
30 giây chỉ còn là fallback. Người điều phối cũng đóng được yêu cầu của khách mà khách sạn không phục vụ
(`POST .../close?reason=`, lý do bắt buộc, như OPERA đóng service request; REQ-02): task `cancelled_by_reception` giữ
người đang làm, đơn hàng khách đi kèm bị hủy với cùng lý do, activity `withdraw` có `trigger` `dispatcher` và `reason`, case BPMN `withdrawn`
(`PI_ABORT`). Người điều phối giao được mọi task mở chưa ai giữ bất cứ lúc nào, kể cả
trước hạn escalation (dispatcher kiểu HotSOS, REQ-03); category khẩn (`emergency`, `TaskCategory.urgent`) gửi ngay
`TASK_ESCALATED` cho họ lúc tạo (trừ người tạo), pool vẫn nhận offer như thường. Event id thông báo task gắn `updatedAt`
để một task quay lại cùng trạng thái vẫn được báo lại. Khách chỉ đọc bước và thời điểm của yêu cầu của mình (REQ-01):
`TaskResultMapper.forGuest` dựng lại kết quả theo whitelist, activity không có `details` (lý do, ghi chú, phòng) và
`actorStaffId`, task không có `ownerStaffId`, `createdByStaffId`, `lastEditedByStaffId`, `guestName`.

Scheduler `TaskHolderShiftScheduler` (`task.holders.enabled`, mỗi 10 giây, trang 100 task đang giữ) đọc ca qua
`TaskStaffDirectory` (Staff `OnDutyStaff` kèm `expectedEndAt`). Người giữ task còn ≤15 phút ca nhận một
`WORK_SHIFT_ENDING` cho mỗi deadline (event id gắn deadline, nên tăng ca sẽ báo lại); mobile hiện hộp thoại
"Bỏ việc" (`POST .../tasks/release-held`) hoặc tăng ca. Người giữ đã hết ca, dừng ca hoặc bị đình chỉ thì từng
task được trả trong transaction riêng, khóa và kiểm lại người giữ/ca trước khi trả. Notification đọc lại delivery policy của Task hoặc Communication
qua public inbound contract; không đọc bảng của bên tạo sự kiện.

Check-in phòng do staff có `reservation.qr.generate` thực hiện (desk và từng phòng walk-in) gửi `GUEST_QR_READY` qua
port `GuestQrNotifier` của Booking (adapter `NotificationGuestQrAdapter` gọi `EnqueueGuestQrReadyNotificationUseCase`),
chỉ cho chính staff đó, trong cùng transaction check-in; push/SSE đi sau commit. Payload chỉ có id, mã phòng và tên khách đại diện, không có
token hay URL: app mobile tự gọi `POST .../reservations/{id}/qr` bằng session staff rồi hiện QR. Cấp lại QR không thu
hồi QR cũ (JWT không lưu trạng thái, chỉ kiểm lại lượt lưu trú). Kind này chỉ dành cho điện thoại: Extension gửi
`excludeKinds=GUEST_QR_READY` cho inbox, unread-count và read-all nên không hiện, không đếm, không báo desktop, không đánh dấu đã đọc.
Lưu trú kết thúc (finalize checkout hoặc đảo check-in) hoặc đổi phòng thì hand-over hết hiệu lực (CI-08): bộ đóng duy
nhất `ReservationCheckout.closeStay` (và `moveOut` khi đổi phòng) gọi port `GuestQrWithdrawals` →
`WithdrawGuestQrNotificationsUseCase` theo `reservationId` trong cùng transaction, đánh dấu đã đọc và hủy push còn
`PENDING`; mỗi đường rút đúng một lần. Đổi phòng (B39) còn ghi lại `params.roomCode` của mọi thông báo của task đi theo khách
(`TaskNotifications.relocated` → `RelocateTaskNotificationsUseCase`, REQ-07), không push lại.

Communication sở hữu `communication_channel_memberships`: join/leave là trạng thái bền vững,
khác voice session và kết nối SSE. Membership không cấp quyền đọc channel. Khi có tin nhắn mới,
Communication chọn thành viên còn tham gia và có quyền đọc hiện tại, loại người gửi, rồi gọi
Notification trong cùng transaction. Retry cùng client message ID không tạo thông báo mới.
Channel của yêu cầu khách luôn tới người đang giữ task, kể cả khi họ chưa từng mở chat (không cần membership). Khi chưa
ai giữ, tin của khách đi qua port `CommunicationGuestMessageAlerts` tới Task `AlertGuestMessageUseCase`, gửi
`TASK_GUEST_MESSAGE` cho người điều phối đang trong ca (REQ-04); đây là một offer, claim/assign/escalation sẽ resolve nó.
Số tin và thời điểm tin mới nhất của channel (`messageCount`, `lastMessageAt`, R6-web-16) là read port
`ChannelMessageMetrics` của chính Communication: một query gom nhóm cho cả trang channel, không N+1, không đọc chéo context.
Notification sở hữu `notifications`, `notification_push_devices`, `notification_push_deliveries`;
`read_at` độc lập với `push_status`. Notification channel có `channel_id`/`message_id`, không tạo Task giả.
Offer task (`TASK_AVAILABLE`, `TASK_REMINDER`, `TASK_ESCALATED`, `TASK_GUEST_MESSAGE`) là lời mời cho cả pool: khi Task gọi cancel (claim,
assign, release, complete, cancel, delete) Notification đặt `read_at` cho mọi offer chưa đọc của task và gửi SSE resync
cho từng inbox bị ảnh hưởng; vòng offer mới (`TaskBroadcast.available`) resolve offer cũ trước khi gửi, nên mỗi người chỉ
giữ một offer sống. Người mất offer đọc kết quả qua Task `ReadTaskOfferUseCase` (`GET .../tasks/{id}/offer`), không đọc
được chat, file hay lịch sử. Task đọc tên khách qua `TaskGuestNames` (adapter crosscontext: Booking
`ReadReservationBookingUseCase` rồi Guest `ReadGuestSummariesUseCase`, chỉ lấy họ tên).

FCM chỉ chạy sau commit và kiểm tra lại membership, quyền người nhận, trạng thái channel/message
trước mỗi lần gửi. Push channel hết hạn sau 24 giờ. LiveKit thuộc Communication; FCM và per-device
retry thuộc Notification. Inbox SSE thuộc Notification và xác thực lại token trên mỗi cập nhật/heartbeat.

Notification phục vụ hai loại người nhận qua cùng một pipeline, tham số hoá bằng `NotificationAudience`
(`STAFF`, `OWNER`) và `NotificationRecipient(audience, id)`. Owner không phải staff nên có bộ bảng riêng
cùng hình dạng: `owner_notifications`, `owner_notification_push_devices`, `owner_notification_push_deliveries`.
`PushRepositories` và `NotificationInboxRepositories` (`domain/port/outbound`) chọn repository theo audience;
`adapter/outbound/persistence/NotificationTables` là nơi duy nhất biết tên bảng và cột người nhận. Cùng các route
`/api/notification/accommodations/{id}/...` phục vụ cả hai: `NotificationAccess.require` suy ra người nhận từ actor
(Staff phải đang trong ca ở đúng accommodation; Owner phải sở hữu accommodation còn hoạt động, ngược lại 404).
Một FCM token chỉ thuộc identity đăng nhập sau cùng trên thiết bị: đăng ký ở audience này thu hồi token đó ở audience kia.
SSE `resync` và FCM data dùng khoá `staffId` cho Staff, `ownerId` cho Owner. Owner nhận kind `PROCESS_BOTTLENECK`;
kind này mang `process_id` (không có `request_id`/`channel_id`) và luôn đủ điều kiện push cho tới khi hết hạn.
Owner còn nhận `SUPPORT_TICKET_REPLIED` và `SUPPORT_TICKET_STATUS_CHANGED` khi bên đang xử lý ticket của khách sạn
(Agency hoặc Admin) trả lời công khai hoặc đổi trạng thái; hai kind này mang `ticket_id`, chỉ hiện ở chuông Console
(`push_status` là `NOT_REQUESTED`, không FCM, không email).

Admin không thuộc accommodation nên có inbox riêng `admin_notifications` (audience `ADMIN`), không có device
hay push; `NotificationAudience.HOTEL` (`STAFF`, `OWNER`) là các audience có push. Support báo cho mọi Admin
đang hoạt động khi Agency mở ticket của chính nó, và khi Admin là bên đang xử lý ticket khách sạn (khách sạn không có
Agency, hoặc Agency chuyển cho Admin): ticket mở (`SUPPORT_TICKET_OPENED`), chuyển (`SUPPORT_TICKET_TRANSFERRED`) và
khách sạn trả lời (`SUPPORT_TICKET_REPLIED`), qua adapter crosscontext của Support, lấy danh sách Admin qua use case
của Authentication. SSE `resync` của Admin dùng khoá `adminId` và không gắn accommodation.

Agency cũng có inbox console riêng `agency_notifications` (audience `AGENCY`, khoá SSE `agencyId`), không device hay
push. Support (ticket, yêu cầu dùng thử) và Agency (chuyển khách sạn khi khoá Agency) ghi vào inbox qua adapter
crosscontext của mình, trong cùng transaction. Notification lọc người nhận theo quyền hiện tại qua
`AuthorizeAdminActionUseCase`: ticket khách sạn cần `admin.ticket.read`, yêu cầu dùng thử cần `admin.trial.read`,
khách sạn được chuyển cần `admin.client.read`; ticket do chính Agency gửi luôn được báo. Người thực hiện không tự báo
cho mình.

## Configuration

Configuration sở hữu `business_policies` và `system_flags`. Catalog gồm
`task.sla` (mặc định reminder 5 phút, escalation 10 phút; `0 < reminder < escalation`),
`task.sla.reminder_enabled` (mặc định `true`) và các policy PMS trong `BusinessPolicyKey`
(`stay.*`, `booking.hold`, `tax.vat`, `finance.cash_shift_mode`, `einvoice.config`,
`guest.identity_retention`), mỗi key có value object riêng và kiểm tra chặt.
Context khác đọc giá trị hiệu lực qua public `ReadPmsPoliciesUseCase` (không actor, tham gia
transaction của caller). Mọi create/update/delete cần action OTP;
Owner giới hạn theo ownership, Staff cần explicit permission. Tám quyền CRUD/read
được thêm vào template Manager, không tự bổ sung vào grant của Staff đã tồn tại.
Integration configuration đang hoãn.

Task đọc snapshot hiệu lực qua local port `TaskSlaConfiguration` và consumer adapter
`ConfigurationTaskSlaAdapter`, gọi public `ReadTaskSlaConfigurationUseCase`. Reader nội bộ
này chỉ đọc Configuration, không gọi ngược Authentication/Authorization. Xóa giá trị lưu
trả về mặc định. SLA mới áp dụng cho task chưa có người nhận còn trong pool, tính từ
`createdAt`; task đã được nhận hoặc đã escalation giữ trạng thái. Notification nhận
eligibility và expiry hiện tại qua public contract của Task để kiểm tra lại thông báo
đang chờ; không đọc bảng Configuration hoặc khôi phục thông báo đã kết thúc.

## Pricing

Pricing sở hữu `room_type_rates`, `seasonal_price_rules`, `vouchers`, `voucher_redemptions`.
Công thức hợp đồng 02 §2 nằm trong domain thuần; mọi phép làm tròn là
`floor((2n + d) / 2d)` trên số nguyên chính xác (bằng `Math.round` của JS, không sai số dấu
phẩy động) và tràn số trả `PRICING_INVALID_INPUT`. Pricing đọc múi giờ qua
`ReadAccommodationContextUseCase`, hạng phòng qua `ReadRoomTypeFactsUseCase`, `stay.surcharge` và
giờ chốt ngày kinh doanh `finance.cash_shift_mode.businessDayClosesAt` qua `ReadPmsPoliciesUseCase`
(khách đến trước giờ chốt thuộc ngày kinh doanh hôm trước, B76); không đọc `ReadAccommodationPmsModeUseCase` vì Pricing không bị chặn
bởi chế độ PMS (00-COMMON chỉ chặn booking, billing, finance, inventory, einvoice). Persistence
dùng `JdbcTemplate` (khóa `FOR UPDATE`, advisory lock sinh mã voucher, dịch lỗi trùng mã) và tham
gia transaction JPA hiện hành. Cổng hệ thống cho Booking không có actor, tham gia transaction của
bên gọi; lỗi trong đó làm transaction của booking chỉ còn rollback.

## Finance

Finance sở hữu ca thu ngân, sổ quỹ và công nợ. Mọi ghi tiền (phiếu tay, hủy phiếu, tất toán,
`RecordCashEntry`) đi qua cổng ca trong `CashShiftPolicy`, đọc `finance.cash_shift_mode` qua
`ReadPmsPoliciesUseCase` và ngày kinh doanh theo `time_zone` của cơ sở qua
`ReadAccommodationPmsModeUseCase`; ghi bị chặn khi PMS bên ngoài đang chạy. Chi phí bảo trì kiểm
task qua `ReadTaskOutcomesUseCase`. Phiếu thuộc chứng từ khác (payment, tất toán, đơn dịch vụ) chỉ
chủ chứng từ đảo được qua `ReverseOwnedCashEntryUseCase`. Một ca mở được giữ bằng advisory lock và
unique index; cổng ca khóa `FOR SHARE` ca đang mở, đóng ca khóa `FOR UPDATE`. Ca quá hạn tính theo ngày quỹ
(giờ địa phương lùi `businessDayClosesAt`, mặc định 06:00), không theo nửa đêm. Phiếu chi CASH mới (`CashBook.record`)
giữ advisory lock theo ca và không được vượt tiền mặt dự kiến của ca (`FINANCE_SHIFT_CASH_INSUFFICIENT`).

## Billing

Billing sở hữu folio của booking. Mỗi dòng giữ giá trước VAT và VAT khóa theo `tax.vat` lúc ghi (null = KCT;
phí hủy/no-show và miễn phí không VAT). Phí phát sinh lúc trả phòng chọn VAT từng dòng (`ExtraVat`, CO-02):
`HOTEL_RATE` theo `tax.vat`, `FULL_RATE` 10 % khi bật VAT cho hàng chịu thuế TTĐB (bia, rượu, thuốc lá không được giảm
còn 8 %), `NONE` = KCT cho tiền bồi thường hư hỏng. `total = Σ (amount + vat)`, `paid = Σ PAYMENT − Σ REFUND`, `balance = total − paid`
luôn tính từ các dòng, không lưu cột tổng. API HTTP `/api/billing/accommodations/{id}/bookings/{bookingId}`
(đọc folio, điều chỉnh, thanh toán, hoàn tiền) xác thực qua Authentication và phân quyền `billing.*`
qua Authorization; mọi ghi trả `BILLING_PMS_MODE_EXTERNAL` khi PMS của cơ sở không phải StayFlow
(`ReadAccommodationPmsModeUseCase`). Thanh toán trước check-in là nhóm quỹ `DEPOSIT`, sau check-in là
`ROOM_PAYMENT`; booking đã hủy vẫn thu được tối đa số dư còn nợ (phí hủy vượt tiền cọc, nhóm
`ROOM_PAYMENT`), thanh toán hoặc hoàn tiền đưa số dư của booking đã hủy về 0 thì đóng folio; hoàn tiền ghi một phiếu `OUT`/`REFUND` mới (không đảo phiếu gốc), tối đa bằng phần trả
thừa. Payment qua quầy gọi `RecordCashEntryUseCase` của Finance trong cùng transaction với `refType = PAYMENT`
và lưu `cash_entry_id`/`cash_shift_id`; lỗi cổng ca giữ nguyên mã `FINANCE_SHIFT_*`. Payment ghi công nợ
(`OTA_COLLECT`, `DIRECT_BILL` "Chuyển công nợ") không ghi sổ quỹ, không qua ca: nó mở công nợ phải thu qua
`OpenReceivableUseCase` và lưu `debt_id`, hoàn tiền của nó giảm công nợ đó qua `CreditReceivableUseCase`
(`payments_backing_check`: mỗi payment có đúng một trong dòng quỹ và công nợ). Booking đóng bằng hủy, no-show hoặc
hết giữ chỗ mà còn số dư dương tự đi đúng đường này qua `TransferClosedBalanceUseCase`, không cần quyền của quầy; công
nợ đứng tên người đặt, chép SĐT và email từ hồ sơ, `debts.personal_contact` xóa liên hệ đó khi công nợ `SETTLED`/`VOID`.
`ConfirmPaidHoldUseCase` chỉ dùng `BookingJournal` chứ không dùng `BookingDesk`, vì desk gọi tới payment khi booking
đóng. Idempotency theo
`(accommodation, Idempotency-Key)` cộng fingerprint SHA-256 `(folioId, kind, method, amount)`: tra key,
khóa `pg_advisory_xact_lock`, tra lại, khóa booking nếu tiền trả cho một `HOLD`
(`ConfirmPaidHoldUseCase` xác nhận booking trong cùng transaction, đúng thứ tự booking trước folio của lệnh hủy),
rồi khóa folio `FOR UPDATE`. Cổng hệ thống cho Booking/Inventory
(mở folio, thay dòng ROOM/DISCOUNT, ghi dòng một lần theo `ref`, sửa dòng dịch vụ, đóng khi `balance = 0` (còn nợ là `BILLING_BALANCE_DUE`, trả thừa phải hoàn trước),
hủy booking với phí hủy) join transaction của caller qua `TransactionTemplate` REQUIRED.

Billing đọc booking qua `ReadBookingForBillingUseCase` → `ReadBookingForBillingService` →
`BookingForBillingReader` (JdbcTemplate chỉ đọc `bookings`, luôn lọc theo accommodation), gọi từ
`billing/adapter/outbound/crosscontext/BookingBillingAdapter` qua port `BillingBookings` của Billing. Chiều
ngược lại Booking gọi cổng folio của Billing; lát đọc này chỉ phụ thuộc reader nên không có vòng bean.

## Booking

Booking sở hữu `bookings`, `reservations`, `booking_history`; reservation là dòng phòng trước check-in và lượt ở sau check-in, giữ nguyên ID. API `/api/booking/accommodations/{id}`
(danh sách, chi tiết, phòng trống, tape chart, tạo, walk-in, sửa theo `version`, xác nhận, hủy) xác thực
qua Authentication, phân quyền `booking.booking.*` (walk-in thêm `booking.stay.check_in`) qua
Authorization; mọi ghi trả `BOOKING_PMS_MODE_EXTERNAL` khi PMS không phải StayFlow. Domain thuần giữ vòng đời
(`HOLD → CONFIRMED → CHECKED_IN → CHECKED_OUT`, `CANCELLED`, `NO_SHOW`), luật trùng khoảng `[in, out)`, sức
chứa theo hạng phòng và `OccupancyCalculator`. Application điều phối qua port outbound; adapter
`crosscontext` gọi Property (phòng, hạng phòng, chế độ PMS), Configuration (`booking.hold`), Guest (ensure/tìm khách, tên), Pricing (báo giá,
voucher) và Billing (folio) — tất cả cổng hệ thống join transaction của Booking. Mỗi ghi khóa
`pg_advisory_xact_lock` theo phòng theo thứ tự id rồi kiểm lại; mã `BK<YY>-<NNNN>` cấp dưới advisory lock.
Tạo, walk-in và sửa ngày (kể cả khi đang ở) qua `BookingDesk.requireNightlyDeparture` từ chối phòng giá DAY trả
phòng không sau ngày kinh doanh nhận phòng (CO-09, đọc từ báo giá: phòng DAY có đêm định giá vào ngày trả phòng).
Khi sửa, quy tắc chỉ áp cho dòng được đặt lại: mọi dòng khi đổi ngày, dòng mới, hoặc dòng đổi gói giá; dòng cũ đặt
trước quy tắc vẫn sửa được ghi chú, phòng, voucher.
Job mỗi phút ở `adapter/inbound/scheduling` (tắt bằng `booking.jobs.enabled=false`) hủy HOLD hết hạn và
đánh NO_SHOW, mỗi booking một transaction. Check-in/checkout từng phòng (phần 2) dựng tiếp trên
`BookingDesk`, `BookingRepository` và các cổng nội bộ `RegisterBookingStayUseCase`/`CloseBookingStayUseCase`.

Phần 2: `CheckInRoomService` (khóa phòng + hạng phòng, Guest đăng ký giấy tờ, Booking kích hoạt reservation,
Pricing/Billing phụ phí nhận sớm), `InHouseBookingEditor` (booking CHECKED_IN chỉ gia hạn check-out, sửa
dòng PENDING, ghi chú) và `CheckoutFlow` (một hàng `booking_checkouts`; initiate → task kiểm phòng qua Task
`CreateCheckoutInspectionTaskUseCase`/`ReadTaskOutcomesUseCase` → charges qua Billing
`ReplaceCheckoutChargesUseCase` và Pricing `QuoteLateCheckOutUseCase` → trả chìa → finalize đóng lượt ở,
folio và xóa sensitive; trả chìa và finalize chờ tiền đơn khách buồng phòng còn giữ, đọc qua port
`BookingGuestCash` → Inventory `ReadPendingGuestCashUseCase`, và chờ mọi đơn dịch vụ NEW/PREPARING của booking được
giao hoặc hủy, đọc qua port `BookingOpenOrders` → Inventory `ReadOpenBookingOrdersUseCase`). Mỗi bước idempotent trong một transaction; sau commit finalize gọi port
`CheckoutInvoiceDrafts` (adapter gọi Einvoice `CreateCheckoutDraftUseCase` trong transaction riêng), lỗi
chỉ ghi log. Khách gửi yêu cầu trả phòng qua `GuestCheckoutController` với Guest ACCESS JWT: subject là
reservation id nên khách chỉ chạm đến booking của lượt ở của mình. Khi phòng khác của booking còn ở, yêu cầu chỉ
đánh dấu `reservations.checkout_requested_at` của phòng khách đó và mở task kiểm phòng riêng (B73); quầy kết thúc
bằng `CheckOutRoomService`. `CheckoutGuards` (port `BookingGuestCash`/`BookingOpenOrders`, lọc theo
`reservationId` khi trả một phòng, B81) dùng chung cho checkout cả booking và từng phòng; phụ thu trả muộn của từng
phòng (B74) quote qua `StayDeparture.lateQuote` theo ngày rời thực tế và ghi một dòng `ROOM_LATE_CHECK_OUT` qua
`BookingStayCharges`. Trả một phòng khi policy bắt kiểm phòng (CO-04) chờ task kiểm phòng của chính phòng đó qua
`CheckoutFlow.roomInspected` (đánh dấu yêu cầu như khách yêu cầu, commit task rồi mới từ chối
`BOOKING_INSPECTION_PENDING`), hoặc ghi chú K1 của người có `task.task.complete`; phí phát sinh của phòng ghi qua
`BookingStayCharges.postRoomExtras` thành dòng EXTRA `ROOM_CHECKOUT_EXTRA` / `bookingRoomId:n` (Billing
`PostChargeCommand.vat`), không bị bước `charges` của booking thay thế. `CancelCheckoutService` (B73) gọi `CheckoutFlow.cancel`: khóa booking rồi checkout, rút task
kiểm phòng chưa xong qua Task `CancelCheckoutInspectionsUseCase` (port `BookingInspections.cancel`), gỡ phụ thu trả
muộn qua Billing `ReplaceCheckoutChargesUseCase` (`keepExtras`), trả lại đêm cho phòng bị cắt sớm và xóa hàng
`booking_checkouts`; có `bookingRoomId` thì gọi `CheckoutFlow.cancelRoomRequest`, chỉ rút yêu cầu và task kiểm phòng
của phòng đó. Bước charges quote phụ thu trả muộn từng phòng còn ở qua `StayDeparture.lateQuotes`
(`LateSurchargeRule.decide` quyết một lần cho tổng) và ghi mỗi phòng một dòng `LATE_CHECK_OUT` với refId là booking
room.

## Inventory

Inventory sở hữu nhà cung cấp, hai kho tách bảng — FRONT `catalog_items` (hàng/dịch vụ bán cho khách) và
INTERNAL `internal_items` (vật tư nội bộ, không giá, không VAT, không bán) — chứng từ kho của đúng một kho
(IN/OUT/ADJUST/STOCKTAKE, `DRAFT → POSTED → VOID`), sổ biến động `inventory_movements` chỉ ghi thêm (mỗi dòng
tham chiếu `item_id` hoặc `internal_item_id`, đúng một) và đơn dịch vụ (chỉ bán từ FRONT). API HTTP
`/api/inventory/accommodations/{id}` xác thực qua Authentication, phân quyền `inventory.*` qua Authorization;
mọi ghi trả `INVENTORY_PMS_MODE_EXTERNAL` khi PMS của cơ sở không phải StayFlow. `stock` của cả hai kho chỉ đổi
qua sổ biến động: mọi thay đổi khóa các item `FOR UPDATE` theo thứ tự id nên tồn kho không bao giờ âm và
không deadlock. Mã `<PREFIX><YY>-<NNNN>` cấp dưới `pg_advisory_xact_lock`. Qua `adapter/outbound/crosscontext`
Inventory gọi Finance (`OpenPayableUseCase`/`VoidPayableUseCase` cho công nợ AP của phiếu nhập,
`RecordCashEntryUseCase`/`ReverseOwnedCashEntryUseCase` cho đơn walk-in, `ReadSupplierPayablesUseCase`),
Billing (`PostChargeUseCase`/`UpdateServiceChargeUseCase` cho đơn theo booking), Booking
(`ReadBookingForBillingUseCase`; `ReadBookingFactsUseCase` cùng Guest `ReadGuestSummariesUseCase` để đơn theo
booking hiện mã booking và tên người đặt lúc đọc, không lưu bản sao tên khách) và Property
(`ReadAccommodationPmsModeUseCase`); tất cả join transaction
của Inventory và giữ nguyên mã lỗi của context kia, riêng `FINANCE_DEBT_HAS_SETTLEMENT` thành
`INVENTORY_DOCUMENT_HAS_SETTLED_DEBT`. Đơn dịch vụ dùng `version` lạc quan cộng khóa hàng `FOR UPDATE`.
Thu tiền đơn walk-in bắt buộc `Idempotency-Key`: key và fingerprint SHA-256 của request lưu trên phiếu quỹ
(`cash_entries.idempotency_key`), Inventory khóa advisory theo key rồi tra phiếu qua
`ReadCashEntryByIdempotencyKeyUseCase` để trả lại đơn cũ (cùng body) hoặc `INVENTORY_IDEMPOTENCY_CONFLICT`;
phiếu khác chiếm key đồng thời vi phạm unique index và rollback toàn bộ transaction.

Đơn của khách (minimart PWA, `/api/inventory/accommodations/{id}/guest`, chỉ token khách của lượt ở còn hạn
trong cơ sở đó) bán món FRONT đang bán, giá hiển thị đã gồm `tax.vat` như folio sẽ tính. Chỉ đặt khi booking
`CHECKED_IN` (`INVENTORY_ORDER_BOOKING_NOT_IN_HOUSE`); hàng bị giữ ngay (thiếu thì
`INVENTORY_ORDER_STOCK_SHORT` kèm `stock` còn lại); `Idempotency-Key` sinh id đơn theo lượt ở. Mỗi đơn mở một
task `serving` trong case BPMN của khách (`service_orders.reservation_id/task_id/settlement` CASH|ROOM, có cả ba
hoặc không có gì). Tiến độ đơn đi theo task: task hoàn thành thì đơn SERVED và ghi folio (booking phải còn
in-house, nếu không task không hoàn thành được và lễ tân hủy đơn); khách hủy task thì đơn CANCELLED và trả hàng.
Quầy không đổi trạng thái hay sửa đơn khách (`INVENTORY_ORDER_GUEST_MANAGED`), chỉ được hủy: đơn chưa SERVED rút
task về `cancelled_by_reception` qua `WithdrawTaskUseCase`. Thứ tự khóa luôn là task trước, đơn sau.
Đơn CASH: buồng phòng hoàn thành task phải trả lời `cashCollected` (thiếu thì
`INVENTORY_ORDER_CASH_ANSWER_REQUIRED` kèm `total`). Đã thu thì đơn giữ `cash_collected_by/amount/at`, tiền nằm ở
buồng phòng chờ nộp; khách không trả thì đơn chỉ còn trên folio. Lễ tân "Đã nhận" ghi một payment `CASH` vào folio
qua Billing `RecordPaymentUseCase` (key `guest-cash:{orderId}`, ca quỹ đang mở) và lưu `cash_payment_id`. Booking
đọc `ReadPendingGuestCashUseCase` để chặn key-returned/finalize (`BOOKING_CHECKOUT_CASH_PENDING`) và
`ReadOpenBookingOrdersUseCase` để chặn khi còn đơn NEW/PREPARING (`BOOKING_CHECKOUT_OPEN_ROOM_ORDERS`); hủy đơn còn tiền
chờ nộp bị chặn (`INVENTORY_ORDER_CASH_PENDING`). Việc nộp tiền không ghi vào BPMN.

## Einvoice

Einvoice sở hữu hóa đơn điện tử theo contract 07: nháp thủ công (sửa, xóa, xuất xlsx 18 cột qua Apache POI,
ghi nhận số đã phát hành tay) và phát hành qua MISA meInvoice (preview, issue, reconcile). API
`/api/einvoice/accommodations/{id}/invoices` và `/provider` xác thực qua Authentication, phân quyền
`einvoice.invoice.*`/`einvoice.provider.manage` qua Authorization, mọi query lọc theo accommodation; mọi ghi
trả `EINVOICE_PMS_MODE_EXTERNAL` khi PMS không phải StayFlow. Dữ liệu nháp đọc qua `adapter.outbound.crosscontext`:
Configuration `ReadPmsPoliciesUseCase` (`einvoice.config`, `tax.vat`), Billing `ReadFolioLinesUseCase`, Booking
`ReadBookingForBillingUseCase` và `ReadBookingRoomNightsUseCase` (dòng tiền phòng theo đêm), Guest
`ReadGuestSummariesUseCase`, Finance `ReadReceivablePartiesUseCase` (CO-07: nháp mới của booking đã chuyển công nợ
DIRECT_BILL cho đúng một con nợ xuất cho con nợ đó thay vì người đặt). HTTP tới MISA nằm sau port
`EinvoiceProviderGateway` (`HttpMisaGateway`), chỉ gọi endpoint trong allowlist; các lần gọi cùng
`(accommodation, serial)` tuần tự bằng khóa trong tiến trình rồi `pg_try_advisory_lock` (chờ không giữ connection,
quá 30 s trả `EINVOICE_CONFLICT`), mỗi lần gọi ghi `einvoice_provider_attempts`
trong transaction riêng (chỉ tóm tắt, không credential, không dữ liệu người mua). Kết quả không rõ của lệnh
insert đặt `outcomeUnknown` và chặn phát hành lại tới khi reconcile theo RefID; hóa đơn `FAILED` còn TransactionID MISA được reconcile trước khi preview, chỉ MISA từ chối rõ ràng mới được gửi lại; từ chối rõ ràng xóa TransactionID, đổi RefID mới và cho hủy cục bộ, draft MISA không có (chưa nhận) thì `FAILED` gửi lại được. Credential MISA niêm phong
AES-256-GCM (AAD gắn accommodation, key id + retired keys như giấy tờ khách) vào `secret_ref`; lưu hoặc test
kết nối cần action OTP gắn với body và trạng thái đã lưu. `CreateCheckoutDraftUseCase` chạy REQUIRES_NEW:
Billing đánh dấu rollback-only transaction mà nó tham gia khi lỗi, nên booking thiếu folio chỉ được bắt
(`EinvoiceFolioMissing` → `null`) sau khi transaction riêng kết thúc, không làm hỏng checkout.

## Reporting

Reporting theo contract 08 không sở hữu bảng nào và không chạy SQL trên bảng của context khác: mọi số liệu đọc
qua fact port công khai của context sở hữu từ `adapter.outbound.crosscontext`, trong một transaction chỉ đọc
của request. Fact port không có actor, lọc theo accommodation, tham gia transaction của caller và bị chặn
(≤ 366 ngày hoặc một trang): Billing `ReadPostedRevenueFactsUseCase`; Booking
`ReadOccupancyFactsUseCase`, `ReadRoomTypeOccupancyFactsUseCase`, `ReadBookingFactsUseCase`,
`ReadRoomBookingFactsUseCase`, `ReadOverdueStayFactsUseCase`, `ReadStayRevenueFactsUseCase`,
`ReadStayArrivalFactsUseCase` (lượt đến của kỳ phân tích, kể cả khách vãng lai không có booking); Guest
`ReadStayGuestFactsUseCase` (chỉ `guest_common` của khách khai báo, không bao giờ `guest_sensitive`); Property `ReadRoomOutOfOrderFactsUseCase`; Finance
`ReadCashFactsUseCase`, `ReadCashHourFactsUseCase` (dòng tiền theo giờ của khách sạn cho trang Phân tích, đã trừ các phiếu hủy nằm trọn trong kỳ), `ReadDebtFactsUseCase`; Inventory `ReadStockFactsUseCase`,
`ReadServiceSalesFactsUseCase`; Pricing `ReadVoucherUsageFactsUseCase`; Einvoice `ReadEinvoiceFactsUseCase`;
Task `ReadOpenTaskFactsUseCase`. API `/api/reporting/accommodations/{id}` xác thực qua Authentication, phân
quyền `reporting.dashboard.read`, `reporting.report.read`, `reporting.report.export`,
`reporting.night_audit.read` qua Authorization (trang Phân tích dùng `reporting.analytics.read`, không gán được cho nhân viên
nên chỉ Owner và manager, và đi kèm cụm `OPERATIONS_INSIGHTS`; ba endpoint `/analytics/{guests,cash,demand}` nhận `from`/`to` (instant, tối đa 366 ngày, không sau ngày hôm nay của khách sạn; `AnalyticsPeriod`
quyết định và trả mã `REPORTING_ANALYTICS_RANGE_*`) và dùng cùng máy tính công suất/dòng tiền, định nghĩa "lượt đến" ở `AnalyticsStays`); báo cáo là đọc nên không bị chặn bởi chế độ PMS. Công thức
OCC/ADR/RevPAR, chia đều doanh thu phòng theo đêm kinh doanh (phần dư vào đêm cuối) và dòng tổng tính lại từ
tổng đếm nằm trong domain thuần; xlsx render qua Apache POI sau port `ReportWorkbook`. Night audit chỉ báo
cáo, không sửa dữ liệu; `figures` của nó là đúng dòng của ngày đó trong báo cáo doanh thu theo ngày và báo cáo
công suất. Ngày đã đóng (trước hôm nay của khách sạn) được kiểm tra tại `asOf` = nửa đêm đầu ngày kế tiếp
(R6-web-05), mỗi context tự trả trạng thái tại thời điểm đó qua use case của mình: Booking
`ReadOverdueStayFactsUseCase` (phòng còn ở quá giờ trả theo giờ nhận/trả của từng dòng phòng), Task
`ReadOpenTaskFactsUseCase` với `openAt` (lịch sử `complete`/`cancel`/`withdraw`), Finance `ReadCashFactsUseCase`
với `openAt` (ca mở tại thời điểm đó); hóa đơn điện tử không có lịch sử trạng thái nên chỉ tính hóa đơn còn chờ
mà không đổi từ trước `asOf` 24 giờ. Trạng thái phòng không có lịch sử nên hai kiểm tra trạng thái phòng chỉ
chạy cho hôm nay. Doanh thu dồn tích (B38, `RevenueRecognition`): tiền phòng theo từng đêm lưu trú, giảm giá và VAT phòng
chia theo các đêm đó, dòng khác theo ngày ghi; báo cáo theo nguồn, báo cáo khách và nguồn trên dashboard cộng
cùng các phần đó theo từng booking; phòng sẵn có trừ phòng ngừng bán cuối ngày (B57,
`RoomAvailability`). Tên và số điện thoại khách chỉ đi vào báo cáo khách, không bao giờ ghi log.

## Data import

`dataimport` không sở hữu bảng và không ghi thẳng vào bảng của context khác. Mỗi dòng của file đi qua đúng
use case mà màn hình nhập tay dùng (Property, Pricing, Inventory), nên dòng nhập từ Excel qua cùng luật,
quyền và audit như dòng nhập tay. Identity lấy từ Authentication, quyền kiểm tra qua Authorization (cần đủ 16
quyền của từng sheet theo `ImportPermission.of`, kể cả phần gói đăng ký cho phép; không có quyền mới) và khách
sạn phải ở chế độ PMS native, nếu không trả `DATA_IMPORT_PMS_MODE_EXTERNAL`. Quyền được xét theo từng sheet:
`ImportAccess.allowedSheets` trả các sheet người dùng được nhập, không sheet nào thì bị từ chối như một hành động
bị chặn. Sheet không được phép bị bỏ qua khi xem trước (`DATA_IMPORT_SHEET_NOT_ALLOWED`), không có trong file
mẫu, và dòng của sheet đó trong yêu cầu nhập làm cả yêu cầu bị từ chối (403). Xem trước (preview) chạy chính các use case đó trong một transaction luôn bị
rollback (`dryRun`); mỗi dòng nằm trong một savepoint (`PROPAGATION_NESTED`) để dòng bị từ chối chỉ tự hoàn tác
và lý do được ghi lại cho đúng dòng đó. Nhập (apply) chạy lại cùng runner trên các dòng client xác nhận và chỉ
commit khi không dòng nào lỗi: nhập hoặc không nhập gì, không thêm không sửa xóa nào ngoài file. File từ hệ
thống khác được hiểu cột qua port `ImportColumnUnderstanding` (adapter dùng mô hình Jev qua
`OpenRouterSystemOne`, chỉ gửi tên sheet, tiêu đề và vài dòng mẫu); lỗi hoặc quá thời hạn trả
`DATA_IMPORT_UNDERSTANDING_UNAVAILABLE`. Từ file lạ thiếu dữ liệu, `POST /read-file` trả lại đúng những dòng đã
đọc dưới dạng file mẫu StayFlow (cùng writer với `GET /template`), tô màu ô cần điền (`GapMarker`); server không giữ file
đã tải lên, không gọi lại mô hình, và dùng cùng giới hạn dòng, cùng bộ lọc quyền theo sheet như apply.

## Analytics và DiFlow outbox

`diflow_outbox` là nguồn sự thật cho visualize, phát hiện điểm nghẽn và dữ liệu forecast; hàng chưa
gửi đồng thời là hàng đợi đẩy sang DiFlow, nên DiFlow ngừng hoạt động không làm mất event. Không còn
`event_capture`. Mỗi hàng là một event: `client_source` và `actor_id` cho phép tra chi tiết actor qua
API của client, `process_id`/`case_id`/`sequence` định danh process version DiFlow, process instance
và thứ tự liền mạch trong case. `element_id` là BPMN flow node (activity, event, gateway),
`element_instance_id` là một lần thực thi node, `lifecycle` theo XES và `incoming_flow_ids` là các
sequence flow đi vào node. Token, thời lượng và điểm nghẽn được DiFlow suy ra từ các sự thật này.

FK vật lý: `accommodation_id` → `accommodations` (F52) và (`process_id`, `process_version`) → `bpmn_processes`
(F53), đều RESTRICT. `bpmn_processes` giữ XML BPMN theo khóa (id, version), mỗi id có tối đa một version
`is_active`. `actor_id` là tham chiếu logic L10–L13; element, flow và case là id trong định nghĩa BPMN hoặc do
Analytics cấp nên không có FK. Event ghi cùng transaction nghiệp vụ, chỉ cột giao nhận được cập nhật và không purge.

Implementation ở `analytic/`. Analytics cấp mọi id (`case_id`, `event_id`, `element_instance_id`, UUID);
caller không bao giờ gửi. `ProcessEventRecorder` join transaction của bên gọi, khóa `pg_advisory_xact_lock`
theo (process_id, case_id), đọc lịch sử case rồi ghi các event mới với sequence liền mạch. `client_source`
và `schema_version` (`0.1`) lấy từ `analytic.properties`; thiếu cấu hình thì trả UNAVAILABLE.

Ba quy trình đang thu: `Process_GuestServiceRequest` (id element/flow ở `GuestServiceRequestProcess`, phải khớp XML
đã seed; `GuestServiceRequestPostgresTest` kiểm tra bằng xpath), `Process_CheckIn` và `Process_Checkout` (BPMN-04, mô
tả ở cuối mục; `CheckInProcess`/`CheckoutProcess`, kiểm tra bằng xpath trong `CheckInCheckoutPostgresTest`). Task nội
bộ và task dọn phòng không thu.
`POST /api/analytic/accommodations/{accommodationId}/guest-service-requests` (chỉ khách có lưu trú còn hạn
của khách sạn đó) mở case với version đang active, ghi StartEvent + START của `Task_BeginRequest`, trả
`processId`/`processVersion`/`caseId`. PWA gọi khi khách bắt đầu thao tác form. Case bỏ dở (BPMN-02: token còn
ở `Task_BeginRequest` START) bị `AbandonedGuestServiceRequestScheduler` (mỗi phút, `analytic.abandoned-requests.*`)
ghi `PI_ABORT` tại `Task_BeginRequest`, actor null: `reason: idle_timeout` sau 30 phút
(`GuestServiceRequestCase.ENTRY_WINDOW`) hoặc `reason: stay_ended` khi lưu trú hết hạn/đã checkout
(`AnalyticReservationAccess`). Mỗi case quyết lại dưới khóa case trong transaction riêng nên lần submit thắng race vẫn
giữ case. PWA mở case mới cho form giữ quá 25 phút, nên không gửi case sắp bị hủy.
Tạo task của khách bắt buộc kèm bộ ba này (`requests.process_id/process_version/case_id`, nullable cho dữ
liệu cũ, `case_id` unique) và task nhân viên không được kèm; task không có liên kết thì không thu event.
Task báo bước nghiệp vụ qua port `TaskProcessCapture` (adapter `crosscontext` gọi use case Analytics):
submitted, reminded, escalated, claimed, assigned, dispatched, completed, cancelled, withdrawn, released, reassigned, stay_ended. `GuestServiceRequestCase` dựng vị trí
token từ lịch sử case và sinh đường đi BPMN: nhánh nhập text (Flow_4) luôn được chọn; reminder bị bỏ qua
(tắt hoặc escalation đến trước) vẫn ghi với `reminder_skipped: true`; lễ tân giao trước hạn (dispatched) đi cùng
đường escalation nhưng `Timer_EscalationDue` mang `escalation_skipped: true`; `Task_PerformService` START khi claim
hoặc assign; complete ghi PerformService COMPLETE, `Task_NotifyGuestCompletion` và EndEvent; khách hủy ghi
`PI_ABORT` tại node đang chờ; lễ tân rút task (withdrawn) ghi `PI_ABORT` cả khi đang ở `Task_PerformService`; lưu trú kết thúc khi
yêu cầu còn mở (stay_ended, `WithdrawStayTasksUseCase` lúc checkout) ghi `PI_ABORT` như withdrawn nhưng actor null, `reason: stay_ended`. Trả việc (released) ghi `SUSPEND`
trên chính instance `Task_PerformService` (`from_staff_id`, actor null khi scheduler trả); claim lại ghi `RESUME`,
lễ tân assign ghi `REASSIGN` rồi `RESUME`; giao lại khi đang làm (reassigned) ghi `REASSIGN` (`assignee_id`, `from_staff_id`).
Các lifecycle này không có incoming flow; reminder/escalation đến khi đang SUSPEND không sinh event. DiFlow nhận
SUSPEND/RESUME/REASSIGN từ 2.2.2 (token giữ ACTIVE trên activity, thời gian tạm dừng và resource được ghi); bản trước trả 400
nên `V0_1_3` đưa các hàng failed của ba lifecycle này về hàng đợi, và DiFlow 2.2.2 phải chạy trước khi StayFlow 0.1.3 migrate. Bước sai vị trí trả `TASK_PROCESS_CONFLICT` (vd. dùng lại case đã gửi), case
không tồn tại hoặc không khớp khách sạn/version trả `TASK_PROCESS_INVALID_INPUT`; lỗi rollback cả task.
Mọi category task (`TaskCategory.requiredRole`) route tới `housekeeper`, khớp một lane nhân viên của BPMN.

Check-in và checkout (BPMN-04) do Booking báo qua port outbound `BookingProcessCapture` (adapter `crosscontext` gọi
`RecordCheckInProcessUseCase`/`RecordCheckoutProgressUseCase`) trong chính transaction nghiệp vụ: lỗi capture rollback
bước booking, process không active thì không ghi gì. Port chỉ mang sự thật booking, không mang id BPMN; ánh xạ node
nằm ở `CheckInCase`/`CheckoutCase`. Draft có thể mang `occurredAt` (thời điểm server đã lưu); recorder từ chối thời
điểm ở tương lai (`ANALYTIC_EVENT_IN_FUTURE`) hoặc trước event đã có của case (`ANALYTIC_EVENT_OUT_OF_ORDER`).

```text
CheckInRoomService ─────┐                         ┌─ RecordCheckInProcessUseCase ──┐
CheckoutFlow / CO room ─┼─► BookingProcessCapture ┤                                ├─► ProcessEventRecorder
ReservationCheckout(PMS)┘                         └─ RecordCheckoutProgressUseCase ┘
Task (checkout_inspection) ─► TaskProcessCapture ─► RecordCheckoutInspectionProgressUseCase
```

- Check-in: một case đã kết thúc cho mỗi booking room, ghi trọn lúc check-in commit. T0 là lần đầu lễ tân mở mã
  khai báo (`guest_checkin_groups.desk_opened_at`, ghi một lần); nhập tay tại quầy thì T0 = commit (độ dài 0). Bước
  PWA của khách là marker độ dài 0 tại T0. Lần sửa đầu (`corrected_at`) rẽ nhánh `Task_EditGuestInfo`.
- Checkout: một case cho mỗi booking room rời đi; `process_case_subjects` giữ case đang mở của room (unique partial
  trên `closed_at IS NULL`). Case mở lúc bắt đầu checkout và chờ tại `Gateway_MergeTrigger`; kiểm phòng là lựa chọn của lễ tân, không phải policy: `Gateway_InspectionRequired` chỉ được vẽ khi lễ tân chọn (Gửi: nhánh yes cùng event kiểm phòng; Bỏ qua: nhánh no vào `Gateway_MergeInspection`; đã gửi rồi thì rời nhánh kiểm phòng chỉ theo flow có sẵn trong model: kiểm phòng đang mở thì `WITHDRAW` rồi `Flow_15`, đang chờ phân công thì vẽ escalation kèm `*_skipped` rồi quyết định của lễ tân `Flow_33`). Task kiểm phòng mang liên kết case như task khách (`requests_u2` chỉ unique cho
  `manual`). Bước cấp booking (phí, hóa đơn, thanh toán, chìa khóa, finalize) ghi trên mọi case của booking, mang
  `booking_id` và `booking_rooms`. Nhánh thanh toán đọc biến động folio của Billing từ lần ghi phí đầu (port chỉ
  đọc). Hủy checkout ghi `PI_ABORT` (`checkout_cancelled`, `room_request_cancelled`); PMS checkout chỉ hủy case đang
  mở (`pms_checkout`), không mở case.
- Công việc nội bộ và dọn phòng sau checkout: `Process_StaffTask` version 1, một case theo task do server tạo.
  Chờ nhận/phân công → thực hiện → hoàn thành; trả việc là `SUSPEND`, nhận lại là `RESUME` trên cùng activity instance.
  Xóa việc nội bộ chưa có người giữ ghi `PI_ABORT` trong cùng transaction. Task cũ chưa có link không được dựng lịch sử giả.
- Đếm khử trùng: khi đếm bước cấp booking, đếm một lần cho mỗi (`booking_id`, `element_id`) trong các event mang
  `booking_rooms`; bước cấp room (kiểm phòng, trả riêng) đếm theo case.
- Thứ tự triển khai: DiFlow 2.2.2 lên production trước StayFlow 0.1.3, vì `Task_CheckRoom` cũng gửi
  SUSPEND/RESUME/REASSIGN như task khách.

Không polling theo chu kỳ. Ghi event gọi `pg_notify('diflow_outbox')` trong cùng transaction nên
PostgreSQL chỉ phát sau commit, rollback thì không phát. `PostgresProcessEventListener` giữ một
connection `LISTEN diflow_outbox`; mỗi NOTIFY và mỗi lần (re)connect (gồm lúc khởi động) đánh thức
`ProcessEventDispatchTrigger`. Trigger gộp các lần đánh thức trong lúc đang chạy thành một lần chạy lại,
rồi hẹn đúng một lần chạy tại `next_attempt_at` sớm nhất của event chưa gửi, vì retry theo backoff
không có NOTIFY.

`DispatchProcessEventsUseCase` claim một batch tối đa 100 event đến hạn trong một transaction:
`SELECT … ORDER BY next_attempt_at, event_id LIMIT 100 FOR UPDATE SKIP LOCKED` trên partial index
`diflow_outbox_due` (chỉ chứa hàng chưa gửi, nên chi phí theo backlog chứ không theo lịch sử), rồi một câu
`UPDATE … FROM unnest(…)` ghi attempt_count + 1, next_attempt_at = now + min(10s × 2^(attempt_count−1), 5 phút).
Nhiều dispatcher chạy song song nhận các batch rời nhau. Batch được gọi DiFlow ngoài transaction qua
`analytic.diflow.dispatch-concurrency` luồng song song (mặc định 8, platform thread), vì DiFlow chống trùng theo
`event_id` và chịu được sequence đến lệch thứ tự; mọi kết quả được ghi lại trong một transaction. Adapter
`adapter/outbound/diflow` (anti-corruption layer) POST
`/api/workflow/events` với Bearer token: 201/200 → `sent_at`; 4xx khác 401/403/408/429 → `failed_at`;
401/403/408/429/5xx → chờ backoff. Hàng bị từ chối lưu `failure_reason` = `HTTP <status> <error>: <message>` từ body lỗi
của DiFlow (một dòng, tối đa 500 ký tự). Sau khi transaction ghi kết quả commit, port `ProcessEventRejections` (adapter
`adapter/outbound/logging`) ghi một WARN cho mỗi event bị từ chối: `event_id`, process, element, lifecycle, lý do và số
hàng `failed_at` còn trong outbox (đếm qua partial index `diflow_outbox_failed`). Không ghi actor hay attributes. Lỗi kết nối/timeout làm các luồng ngừng lấy event mới, event chưa kịp gửi
được trả lại lượt claim (đến hạn ngay, không tăng backoff) và trigger tạm bỏ qua NOTIFY cho tới
`next_attempt_at` của event vừa thử. DiFlow idempotent theo `event_id` nên giao nhận là at-least-once.
JDK 21 dùng pool platform thread có kích thước đúng `dispatch-concurrency`; reader SSE DiFlow dùng
platform thread daemon riêng, đóng bằng interrupt theo subscription. Không tạo virtual thread trong runtime:
Jackson giữ monitor khi resolve serializer; Kotlin reflection có thể chờ một worker đã unmount, trong khi
các worker khác chiếm hết carrier để chờ monitor đó. `ArchitectureTest` chặn các API tạo virtual thread;
`AnalyticDispatchExecutorTest` kiểm tiến triển qua thứ tự tranh khóa này trong JVM con có thời hạn.
Dispatch và listener tắt mặc định (`DIFLOW_ENABLED=false`) cho tới khi DiFlow nhận contract này; event vẫn nằm trong outbox.
`client_source` gửi cho DiFlow là `stayflow`.
Trên dev, cấu hình DiFlow nằm trong backend env dùng chung hoặc `.env.dev` riêng của worktree;
`compose.sh` chỉ bật dispatch khi có `STAYFLOW_DEV_DIFLOW=1` (hoặc opt-in chung cho provider).
`DIFLOW_BASE_URL` phải trỏ tới endpoint truy cập được từ network riêng của instance.

DiFlow lấy BPMN XML của (`process_id`, `process_version`) chưa biết qua
`GET /internal/analytic/bpmn-processes/{processId}/versions/{version}` (`InternalAnalyticController` →
`ReadBpmnProcessDefinitionUseCase` → `BpmnProcessRepository.definition`). Route trả mọi version kể cả không active,
404 khi không có, 400 khi version < 1 hoặc không phải số. Route không xác thực: security chỉ `permitAll` cho GET
`/internal/analytic/**`, việc chặn prefix `/internal` từ internet thuộc hạ tầng. DiFlow lưu định nghĩa vĩnh viễn,
nên XML của version đã phát hành không được sửa; đổi BPMN phải thêm version mới.

### Cảnh báo điểm nghẽn từ DiFlow

DiFlow là bên phát hiện và sở hữu episode nghẽn: mỗi episode (từ lúc quy trình bắt đầu nghẽn tới khi hết nghẽn) DiFlow
gọi đúng một lần `POST /internal/analytic/bottleneck-alerts`; nghẽn lại là episode mới. StayFlow không tự phát hiện, không
giữ trạng thái episode, chỉ nhận và phát thông báo. Body (snake_case, field lạ bị bỏ qua): `episode_id`, `source`,
`tenant_id` (= `accommodationId`), `process_id`, `process_version`, `status` (`YELLOW`/`ORANGE`/`RED`), `attention_count`.
`InternalAnalyticController` → `ReceiveBottleneckAlertUseCase`: Bearer token so sánh constant-time với
`analytic.diflow.bottleneck-alert.access-token` (`DIFLOW_BOTTLENECK_ALERT_TOKEN`; rỗng thì từ chối mọi alert) → 401;
`source` khác `client_source` hoặc body sai → 400; quy trình không có định nghĩa active hoặc accommodation không tồn tại → 404;
thành công → 204. Route có `SecurityFilterChain` riêng (`bottleneckAlertSecurity`) vì filter identity từ chối Bearer không phải
token định danh. Người nhận do `BottleneckAlertAudienceAdapter` xác định: Owner của accommodation và mọi staff đang active
giữ quyền `analytic.process.monitor` (`ListPermissionHoldersUseCase` của Authorization), không xét ca làm việc.
`NotificationBottleneckAlertAdapter` gọi `EnqueueProcessNotificationUseCase` với event id `{episode_id}:PROCESS_BOTTLENECK`;
unique `(event_id, recipient)` làm việc nhận idempotent, nên DiFlow retry (408/429/5xx) không tạo thông báo thứ hai.
Push hết hạn sau `analytic.diflow.bottleneck-alert.push-ttl` (mặc định `PT1H`); inbox vẫn giữ thông báo.

### Bản đồ quy trình cho Owner và quản lý

Analytics là cổng duy nhất để client đọc lại kết quả phân tích của DiFlow; client không bao giờ gọi DiFlow và token
DiFlow chỉ nằm ở backend. `GET /api/analytic/accommodations/{accommodationId}/process-maps` (`ListProcessMapsUseCase`)
liệt kê mọi quy trình có định nghĩa active kèm kết luận tổng của DiFlow cho khách sạn đó (`ProcessDetection.health()`:
verdict nặng nhất và số bước chậm hơn nền; null khi DiFlow không trả lời) và số lượt đang xử lý (`ProcessActivity.activeCount`
từ snapshot live của DiFlow), để người xem chọn quy trình cần kiểm tra.
`GET .../process-maps/{processId}` (`ReadProcessMapUseCase`) trả bản vẽ của version đang active trong `bpmn_processes` (`nodes`, `edges` theo toạ độ BPMN DI, do
`adapter/outbound/bpmn/DomProcessMapLayoutReader` đọc; pool và lane đứng trước để vẽ dưới) cùng `detection` của DiFlow.
`GET .../process-maps/{processId}/stream` (`WatchProcessActivityUseCase`, SSE, event `activity`) chuyển tiếp luồng live của DiFlow
thành `ProcessActivity`: `activeTokens` theo element ID và `cases` (từng case với các bước mới nhất, để client cho token chạy
theo đúng sequence flow), chỉ gửi khi có thay đổi, và chuyển tiếp keep-alive để phát hiện client đã rời.
Phía đọc nằm ở `adapter/outbound/diflow/HttpDiflowInsightSource`; mọi request gửi `tenant_id` = `accommodationId`
trên path, nên một khách sạn không bao giờ nhận case của khách sạn khác (DiFlow gọi accommodation là tenant).

Quy trình không có định nghĩa active trả 404. Cả ba route yêu cầu quyền `analytic.process.monitor` qua `AuthorizeActionUseCase`: Owner có sẵn toàn bộ catalog,
template `manager` giữ mọi quyền staff gán được nên có quyền này; quyền không kết thúc bằng `.read` nên không nằm trong catalog đọc cấp cho
mọi vai trò. DiFlow không trả lời thì `detection` là `null` và bản vẽ vẫn được trả; luồng live mất DiFlow thì stream
của client kết thúc để client tự kết nối lại. `DIFLOW_ENABLED=false` cho cùng kết quả mà không gọi DiFlow, nhưng danh sách và
bản vẽ trả thêm `analysisEnabled=false` (`ProcessInsightSource.enabled`) để client phân biệt "cài đặt này không có DiFlow"
(vĩnh viễn, không mở stream) với "DiFlow tạm không trả lời".

Mọi update giao nhận đưa hàng ra khỏi `diflow_outbox_due` nên không bao giờ là HOT update; bảng đặt
`autovacuum_vacuum_scale_factor`/`autovacuum_analyze_scale_factor` = 0.01 để index không tích dead entry.
`ProcessEventOutboxLoadTest` (chỉ chạy khi `ANALYTIC_OUTBOX_LOAD_TEST=true`) đo trên 1 triệu event lịch sử,
backlog 5.000, DiFlow giả lập 20 ms: claim đến hạn ~0,05–0,17 ms trước và sau churn; thông lượng 347 event/s
(8 luồng) so với 39,9 event/s của cách gửi tuần tự từng event trước đó.

## Guest

Guest owns guest profiles, identity documents and PWA check-in groups. Personal data is sealed with
AES-256-GCM behind the application port `PersonalDataProtection`; the key material and HMAC identity hash live
in the outbound security adapter, so domain and application never see keys. Staff endpoints authorize through
Authorization (`guest.*` permissions, accommodation scope); public endpoints identify a group only by the
`X-Group-Token` hash and are rate limited in the inbound web adapter. Retention comes from Configuration's
`ReadPmsPoliciesUseCase`; a scheduler purges expired identities and groups. Booking consumes the public
ports, which join its transaction and take no actor.

## Agency and Support

Agency owns agency accounts; Support owns hotel support tickets, an Agency's own tickets to Admin,
conversation and Agency/Admin routing, plus the public free-trial requests (`support_trial_requests`) that
Agencies claim first-come-first-served. Property owns the current hotel Agency and Agency-only customer
onboarding; Authentication owns credential policy and sessions for Owner/Staff/Agency/Admin.

Support mails the free-trial visitor and the active Agencies itself: its crosscontext adapter reads Agency contacts
through `ReadAgencyContactsUseCase`, and the `TrialRequestMail` port is called inside the request transaction but
sends only after commit, best effort, on Support's own bounded mail executor. A lost mail never fails or rolls back
the request; the request stays in the Console. The `SupportTicketMail` port works the same way for hotel tickets: after
commit, best effort, one mail per recipient (the Agency contact or every active Admin, whichever now handles the ticket),
and it shares the sender, links and layout with the trial mail through `MailSettings` and `MailLayout` of `shared/infrastructure/mail`.
The logo those mails load is Support's own resource, served by the public `GET /api/support/mail/stayflow-logo.png` and
named to the mail by the required `SUPPORT_MAIL_LOGO_URL`.

Authentication lays out its verification (OTP) mail itself, mirroring Support's layout rather than sharing it, since
no business model is shared across contexts. Its logo is Authentication's own copy, served by the public
`GET /api/authentication/mail/stayflow-logo.png` and named by the required `AUTHENTICATION_MAIL_LOGO_URL`. Both contexts
read the public website root from the required `STAYFLOW_WEBSITE_URL` for footer links and mail buttons.

### PMS occupancy recognition

`occupancy_applied_at` records when the system recognized occupancy for a stay, whether
from local READY → OCCUPIED activation or a PMS OCCUPIED observation. Property calls
Booking's `RecordPmsOccupancyUseCase` through its own outbound adapter in the same
transaction, including unchanged OCCUPIED observations. Booking owns the marker and
only applies it to a started, unexpired, unfinalized stay; repeat observations preserve it.
When PMS precedes registration or scheduled arrival, the Property occupancy use case
accepts an already OCCUPIED room without writing its status again. DIRTY/MAINTENANCE
still defer activation. A preceding occupied stay with pending checkout blocks the next
stay from adopting its occupancy until that checkout is finalized. Future, expired and
finalized stays are not activated by PMS.

### PMS room-stay identity and cleaning deduplication

Booking owns `reservation_pms_stays`: one provider stay in one physical room,
scoped by accommodation and the provider's account. An accommodation has one PMS, so no
source name is stored. A provider can retain a room-line ID when transferring the entire
stay, so room ID participates in uniqueness. Nullable local reservation and cleaning-task IDs link operations;
PMS-only stays are supported. No historical identity is guessed during migration.

Property continues to mirror PMS status as authoritative, including DIRTY back
to OCCUPIED. Its consuming adapter invokes Booking's public stay-observation
use case inside the existing transaction. Booking coordinates task creation
and stores the returned Task ID atomically; repeated checkout observations reuse
the marker even after the task is completed. Domain repositories and persistence
remain inside Booking; Task still owns lifecycle, routing and notifications.

The Extension has no per-vendor PMS profile: nothing reads provider stay identities
from a PMS page today. The ingestion endpoints and `reservation_pms_stays` stay as the
landing for the Jev navigation core, which will read them later.


## Hotel business audit

Audit owns `hotel_audit_events` and `hotel_audit_event_links`, a hotel-scoped append-only history for owner/authorized staff oversight. Business contexts call a local audit outbound port through their consumer cross-context adapter. Only the public `RecordAuditEventUseCase` contract crosses this boundary. Recording uses the existing transaction (`MANDATORY`), not after-commit delivery; failure rolls back that local business transaction. Independent invoice/provider/retention transactions remain independent. This history does not replace domain ledgers or Analytics/DiFlow outbox.

Read APIs require `audit.event.read`, which includes recorded financial details; no staff grant is added automatically. Names are captured from identity context at recording time. Guest documents, credentials and raw request bodies are excluded by producer allowlists. Links keep references after business-object deletion and never cascade from those objects. There is no retention deletion job or historical backfill in this feature.
