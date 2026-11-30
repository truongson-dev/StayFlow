package com.diid.stayflow.architecture

import com.tngtech.archunit.core.domain.JavaClass
import com.tngtech.archunit.core.domain.JavaClasses
import com.tngtech.archunit.core.domain.JavaCodeUnit
import com.tngtech.archunit.core.importer.ClassFileImporter
import com.tngtech.archunit.core.importer.ImportOption
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test

/**
 * Every use case of a hotel-operating context reaches the plan before it acts: through Authorization's action guard
 * (actor grants within the plan) or through the property's entitlements directly. The call graph is followed from the
 * service through its context's own classes, and into another context through the use cases it calls, interface calls
 * resolving to their implementations, up to the consumer adapter calling one of [GUARDS]. A use case that legitimately acts without that check is listed in [UNGUARDED] with
 * the reason, so a new path that skips the plan fails here instead of shipping.
 */
@Tag("architecture")
class PropertyEntitlementArchitectureTest {
    @Test
    fun `property scoped use cases reach the plan through the guard`() {
        val unguarded =
            useCases()
                .filterNot { service -> reachesGuard(service) }
                .map { it.name.removePrefix("$ROOT.") }
                .toSortedSet()
        val missing = unguarded - UNGUARDED.keys
        val stale = UNGUARDED.keys - unguarded
        assertTrue(
            missing.isEmpty() && stale.isEmpty(),
            "Use cases acting without the plan check:\n${missing.joinToString("\n")}\n" +
                "Listed as unguarded but now guarded or gone:\n${stale.joinToString("\n")}",
        )
    }

    /**
     * Services behind a request (a controller) or a job (a scheduler) of a hotel-operating context. A use case only other
     * contexts call is not listed: it runs inside its caller's checked operation.
     */
    private fun useCases(): List<JavaClass> =
        classes.filter { type ->
            val context = context(type.packageName)
            context in PROPERTY_SCOPED &&
                type.packageName == "$ROOT.$context.application.service" &&
                !type.isInterface &&
                type.allRawInterfaces.any { port ->
                    port.packageName == "$ROOT.$context.application.port.inbound" &&
                        port.directDependenciesToSelf.any { ENTRY.containsMatchIn(it.originClass.packageName) }
                }
        }

    private fun reachesGuard(service: JavaClass): Boolean {
        val seen = mutableSetOf<JavaCodeUnit>()
        val queue = ArrayDeque(service.codeUnits)
        while (queue.isNotEmpty()) {
            val unit = queue.removeFirst()
            if (!seen.add(unit)) continue
            for (call in unit.callsFromSelf) {
                val owner = call.targetOwner
                if (owner.name in GUARDS) return true
                // Stay in the caller's context; another context is entered only through its use cases.
                val ownerContext = context(owner.packageName)
                val useCase = owner.packageName == "$ROOT.$ownerContext.application.port.inbound"
                if (ownerContext != context(unit.owner.packageName) && !useCase) continue
                // Follow the called member in its declaring class and in every implementation of an interface call.
                val name = call.name
                (listOf(owner) + owner.allSubclasses).forEach { type -> queue += members(type, name) }
            }
        }
        return false
    }

    /** The code unit [name] of [type] with the lambdas, default-argument bridges and local functions compiled from it. */
    private fun members(
        type: JavaClass,
        name: String,
    ): List<JavaCodeUnit> =
        // Kotlin names lambdas, default-argument bridges and internal members after the source name, then `$`.
        type.codeUnits.filter { it.name == name || it.name.startsWith("${name.substringBefore('$')}\$") } +
            classes.filter { it.name.startsWith("${type.name}\$$name\$") }.flatMap { it.codeUnits }

    companion object {
        private const val ROOT = "com.diid.stayflow"
        private val ENTRY = Regex("""\.adapter\.inbound\.(web|scheduling)(\.|$)""")

        /** The cross-context entry points that check the plan: the actor guard and the property's entitlements. */
        private val GUARDS =
            setOf(
                "$ROOT.authorization.application.port.inbound.AuthorizeActionUseCase",
                "$ROOT.authorization.application.port.inbound.AuthorizeTenantAdministrationUseCase",
                "$ROOT.subscription.application.port.inbound.ReadPropertyEntitlementsUseCase",
            )

        /** Contexts that operate a hotel, so their use cases are governed by the property's plan. */
        private val PROPERTY_SCOPED =
            setOf(
                "analytic",
                "billing",
                "booking",
                "chatbot",
                "communication",
                "configuration",
                "dataimport",
                "einvoice",
                "finance",
                "guest",
                "inventory",
                "pmsautomation",
                "pricing",
                "property",
                "reporting",
                "staff",
                "task",
            )

        /**
         * Use cases that act without the plan check, each with the reason it is right: platform routes that serve no
         * property, and jobs that only close or settle what a checked operation already started. Stopping them for a
         * hotel whose plan lapsed would leave holds, stays, shifts and retained identities open forever.
         */
        private val UNGUARDED =
            mapOf(
                "analytic.application.service.AbandonGuestServiceRequestsService" to "closes guest requests left open",
                "analytic.application.service.DispatchProcessEventsService" to "delivers events recorded by checked operations",
                "analytic.application.service.ReadBpmnProcessDefinitionService" to "DiFlow reads the platform's process models",
                "booking.application.service.ActivateDueReservationsService" to "starts stays of reservations already made",
                "booking.application.service.ExpireHoldBookingsService" to "releases rooms held by unconfirmed bookings",
                "configuration.application.service.AppUpdatePolicyService" to "the platform's app version policy",
                "einvoice.application.service.ReconcileDueEinvoicesService" to "settles invoices already sent to the provider",
                "guest.application.service.PurgeGuestIdentitiesService" to "the legal retention of guest identities",
                "pmsautomation.application.service.PurgeNavigationHistoryService" to "the retention of PMS navigation runs",
                "staff.application.service.ExpireDueWorkShiftsService" to "ends shifts past their end",
                "staff.application.service.StopCurrentWorkShiftService" to "a staff member ends their own shift",
            )

        private val classes: JavaClasses =
            ClassFileImporter()
                .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
                .importPackages(ROOT)
                .also { check(it.iterator().hasNext()) { "No production classes imported" } }

        private fun context(packageName: String): String = packageName.removePrefix("$ROOT.").substringBefore('.')
    }
}
