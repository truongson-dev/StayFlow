package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.analytic.adapter.outbound.crosscontext.AuthorizationAnalyticAdapter
import com.diid.stayflow.analytic.application.port.outbound.AnalyticActor
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.audit.adapter.outbound.crosscontext.AuthorizationAuditAccessAdapter
import com.diid.stayflow.audit.application.result.AuditFailure
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeAdminActionUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeTenantAdministrationUseCase
import com.diid.stayflow.authorization.application.port.inbound.InitializeStaffAccessUseCase
import com.diid.stayflow.authorization.application.port.inbound.PreviewInitialStaffAccessUseCase
import com.diid.stayflow.authorization.application.port.inbound.ReadStaffAccessBatchUseCase
import com.diid.stayflow.authorization.application.result.AuthorizationDecisionResult
import com.diid.stayflow.billing.adapter.outbound.crosscontext.AuthorizationBillingAdapter
import com.diid.stayflow.billing.application.command.BillingActor
import com.diid.stayflow.billing.application.result.BillingOperationException
import com.diid.stayflow.booking.adapter.outbound.crosscontext.AuthorizationBookingAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.AuthorizationCapabilityAdapter
import com.diid.stayflow.booking.application.command.BookingActor
import com.diid.stayflow.booking.application.port.outbound.ReservationCapability
import com.diid.stayflow.booking.application.result.BookingOperationException
import com.diid.stayflow.booking.domain.exception.ReservationFailure
import com.diid.stayflow.booking.domain.model.ReservationActor
import com.diid.stayflow.booking.domain.model.ReservationActorKind
import com.diid.stayflow.configuration.application.command.ConfigurationActor
import com.diid.stayflow.configuration.domain.exception.ConfigurationFailure
import com.diid.stayflow.dataimport.adapter.outbound.crosscontext.AuthorizationImportAdapter
import com.diid.stayflow.dataimport.application.port.outbound.ImportActor
import com.diid.stayflow.dataimport.domain.exception.DataImportFailure
import com.diid.stayflow.einvoice.adapter.outbound.crosscontext.AuthorizationEinvoiceAdapter
import com.diid.stayflow.einvoice.application.command.EinvoiceActor
import com.diid.stayflow.einvoice.application.result.EinvoiceOperationException
import com.diid.stayflow.finance.adapter.outbound.crosscontext.AuthorizationFinanceAdapter
import com.diid.stayflow.finance.application.command.FinanceActor
import com.diid.stayflow.finance.application.result.FinanceOperationException
import com.diid.stayflow.guest.adapter.outbound.crosscontext.AuthorizationGuestAdapter
import com.diid.stayflow.guest.application.command.GuestActor
import com.diid.stayflow.guest.domain.exception.GuestFailure
import com.diid.stayflow.inventory.adapter.outbound.crosscontext.AuthorizationInventoryAdapter
import com.diid.stayflow.inventory.application.command.InventoryActor
import com.diid.stayflow.inventory.application.result.InventoryOperationException
import com.diid.stayflow.pricing.application.command.PricingActor
import com.diid.stayflow.pricing.domain.exception.PricingFailure
import com.diid.stayflow.property.application.port.outbound.PropertyCapability
import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.model.PropertyActor
import com.diid.stayflow.property.domain.model.PropertyActorKind
import com.diid.stayflow.reporting.adapter.outbound.crosscontext.AuthorizationReportingAdapter
import com.diid.stayflow.reporting.application.port.outbound.ReportingActor
import com.diid.stayflow.reporting.application.result.ReportingOperationException
import com.diid.stayflow.staff.adapter.outbound.crosscontext.AuthorizationStaffAdapter
import com.diid.stayflow.staff.application.port.outbound.StaffActor
import com.diid.stayflow.staff.domain.exception.StaffFailure
import com.diid.stayflow.task.adapter.outbound.crosscontext.AuthorizationTaskAdapter
import com.diid.stayflow.task.domain.exception.TaskFailure
import com.diid.stayflow.task.domain.model.TaskActor
import org.junit.jupiter.api.Assertions.assertDoesNotThrow
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.DynamicTest.dynamicTest
import org.junit.jupiter.api.TestFactory
import org.mockito.Mockito.mock
import com.diid.stayflow.configuration.adapter.outbound.crosscontext.AuthorizationPermissionAdapter as ConfigurationAuthorizationAdapter
import com.diid.stayflow.pricing.adapter.outbound.crosscontext.AuthorizationPermissionAdapter as PricingAuthorizationAdapter
import com.diid.stayflow.property.adapter.outbound.crosscontext.AuthorizationPermissionAdapter as PropertyAuthorizationAdapter

/** Check the public failure contract across tenant boundaries, not just Authorization's internal decision. */
class AuthorizationRequirementContractTest {
    private data class Boundary(
        val name: String,
        val forbidden: String,
        val check: (AuthorizeActionUseCase, String?) -> Unit,
    )

    @TestFactory fun `tenant adapters preserve prerequisites without exposing unknown authorization reasons`() =
        boundaries().flatMap { boundary ->
            listOf(
                "WORK_SHIFT_REQUIRED",
                "SUBSCRIPTION_FEATURE_UNAVAILABLE",
                "SUBSCRIPTION_REQUIRED",
                "UNKNOWN_PROVIDER_REASON",
                null,
            ).map { code ->
                dynamicTest("${boundary.name}: ${code ?: "allowed"}") {
                    val decision = AuthorizationDecisionResult(code == null, code, if (code == null) null else "FORBIDDEN")
                    val expected =
                        when (code) {
                            null -> null
                            "UNKNOWN_PROVIDER_REASON" -> boundary.forbidden
                            else -> code
                        }
                    boundary.check(AuthorizeActionUseCase { decision }, expected)
                }
            }
        }

    private fun boundaries() =
        listOf(
            Boundary("booking", "BOOKING_FORBIDDEN") { authorize, expected ->
                verify<BookingOperationException>(expected, { it.code }) {
                    AuthorizationBookingAdapter(authorize).require(BookingActor("STAFF", "staff", "hotel"), "hotel", "booking.read")
                }
            },
            Boundary("billing", "BILLING_FORBIDDEN") { authorize, expected ->
                verify<BillingOperationException>(expected, { it.code }) {
                    AuthorizationBillingAdapter(authorize).require(BillingActor("STAFF", "staff", "hotel"), "hotel", "billing.read")
                }
            },
            Boundary("finance", "FINANCE_FORBIDDEN") { authorize, expected ->
                verify<FinanceOperationException>(expected, { it.code }) {
                    AuthorizationFinanceAdapter(authorize).require(FinanceActor("STAFF", "staff", "hotel"), "hotel", "finance.read")
                }
            },
            Boundary("inventory", "INVENTORY_FORBIDDEN") { authorize, expected ->
                verify<InventoryOperationException>(expected, { it.code }) {
                    AuthorizationInventoryAdapter(authorize).require(InventoryActor("STAFF", "staff", "hotel"), "hotel", "inventory.read")
                }
            },
            Boundary("einvoice", "EINVOICE_FORBIDDEN") { authorize, expected ->
                verify<EinvoiceOperationException>(expected, { it.code }) {
                    AuthorizationEinvoiceAdapter(authorize).require(EinvoiceActor("STAFF", "staff", "hotel"), "hotel", "einvoice.read")
                }
            },
            Boundary("pricing", "PRICING_FORBIDDEN") { authorize, expected ->
                verify<PricingFailure>(expected, { it.code }) {
                    PricingAuthorizationAdapter(authorize).require(PricingActor("STAFF", "staff", "hotel"), "hotel", "pricing.rate.read")
                }
            },
            Boundary("guest", "GUEST_FORBIDDEN") { authorize, expected ->
                verify<GuestFailure>(expected, { it.code }) {
                    AuthorizationGuestAdapter(authorize).require(GuestActor("STAFF", "staff", "hotel"), "hotel", "guest.guest.read")
                }
            },
            Boundary("analytic", "ANALYTIC_ACCESS_DENIED") { authorize, expected ->
                verify<AnalyticFailure>(expected, { it.code }) {
                    AuthorizationAnalyticAdapter(authorize).require(AnalyticActor("STAFF", "staff", "hotel"), "hotel", "analytic.read")
                }
            },
            Boundary("reporting", "REPORTING_FORBIDDEN") { authorize, expected ->
                verify<ReportingOperationException>(expected, { it.code }) {
                    AuthorizationReportingAdapter(authorize).require(ReportingActor("STAFF", "staff", "hotel"), "hotel", "reporting.read")
                }
            },
            Boundary("dataimport", "DATA_IMPORT_FORBIDDEN") { authorize, expected ->
                verify<DataImportFailure>(expected, { it.code }) {
                    AuthorizationImportAdapter(authorize).require(ImportActor("STAFF", "staff", "hotel"), "hotel", "property.floor.create")
                }
            },
            Boundary("staff", "STAFF_ACCESS_DENIED") { authorize, expected ->
                verify<StaffFailure>(expected, { it.code }) {
                    AuthorizationStaffAdapter(
                        authorize,
                        mock(PreviewInitialStaffAccessUseCase::class.java),
                        mock(InitializeStaffAccessUseCase::class.java),
                    ).require(StaffActor("STAFF", "staff", "hotel"), "hotel", "staff.staff.read", false)
                }
            },
            Boundary("configuration", "CONFIGURATION_FORBIDDEN") { authorize, expected ->
                verify<ConfigurationFailure>(expected, { it.code }) {
                    ConfigurationAuthorizationAdapter(
                        authorize,
                        AuthorizeTenantAdministrationUseCase {
                            error("not called")
                        },
                    ).requirePermission(
                        ConfigurationActor("STAFF", "staff", "hotel"),
                        "hotel",
                        "configuration.business_policy.read",
                        false,
                    )
                }
            },
            Boundary("task", "TASK_FORBIDDEN") { authorize, expected ->
                verify<TaskFailure>(expected, { it.code }) {
                    AuthorizationTaskAdapter(
                        authorize,
                        ReadStaffAccessBatchUseCase {
                            _,
                            _,
                            ->
                            emptyList()
                        },
                    ).require(TaskActor("STAFF", "staff", "hotel"), "hotel", "task.task.read")
                }
            },
            Boundary("property", "PROPERTY_FORBIDDEN") { authorize, expected ->
                verify<PropertyFailure>(expected, { it.code }) {
                    PropertyAuthorizationAdapter(
                        authorize,
                        mock(
                            AuthorizeAdminActionUseCase::class.java,
                        ),
                        AuthorizeTenantAdministrationUseCase {
                            error("not called")
                        },
                    ).requireCapability(
                        PropertyActor(PropertyActorKind.STAFF, "staff", "hotel"),
                        "hotel",
                        PropertyCapability.ROOM_READ,
                        false,
                    )
                }
            },
            Boundary("reservation", "RESERVATION_FORBIDDEN") { authorize, expected ->
                verify<ReservationFailure>(expected, { it.code }) {
                    AuthorizationCapabilityAdapter(
                        authorize,
                    ).requireCapability(
                        ReservationActor(ReservationActorKind.STAFF, "staff", "hotel"),
                        "hotel",
                        ReservationCapability.READ,
                        false,
                    )
                }
            },
            Boundary("audit", "AUDIT_FORBIDDEN") { authorize, expected ->
                verify<AuditFailure>(expected, { it.code }) {
                    AuthorizationAuditAccessAdapter(
                        ReadCurrentIdentityUseCase {
                            AuthenticatedIdentityResult("STAFF", "staff", "hotel", null, emptySet(), emptySet())
                        },
                        authorize,
                    ).requireRead("hotel")
                }
            },
        )

    private inline fun <reified E : Throwable> verify(
        expected: String?,
        noinline code: (E) -> String,
        noinline action: () -> Unit,
    ) {
        if (expected == null) {
            assertDoesNotThrow { action() }
        } else {
            assertEquals(expected, code(assertThrows(E::class.java) { action() }))
        }
    }
}
