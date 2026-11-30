package com.diid.stayflow.configuration

import com.diid.stayflow.configuration.application.port.outbound.ConfigurationUnitOfWork
import com.diid.stayflow.configuration.application.result.PmsPoliciesUnavailable
import com.diid.stayflow.configuration.application.service.ReadPmsPoliciesService
import com.diid.stayflow.configuration.domain.exception.ConfigurationFailure
import com.diid.stayflow.configuration.domain.model.BookingDepositValue
import com.diid.stayflow.configuration.domain.model.BookingHoldValue
import com.diid.stayflow.configuration.domain.model.BusinessPolicy
import com.diid.stayflow.configuration.domain.model.BusinessPolicyKey
import com.diid.stayflow.configuration.domain.model.CashShiftMode
import com.diid.stayflow.configuration.domain.model.CashShiftModeValue
import com.diid.stayflow.configuration.domain.model.ConfigurationKind
import com.diid.stayflow.configuration.domain.model.EinvoiceConfigValue
import com.diid.stayflow.configuration.domain.model.EinvoiceIssueMode
import com.diid.stayflow.configuration.domain.model.EinvoiceProvider
import com.diid.stayflow.configuration.domain.model.EinvoiceProviderMode
import com.diid.stayflow.configuration.domain.model.IdentityRetentionValue
import com.diid.stayflow.configuration.domain.model.StayCheckInOutValue
import com.diid.stayflow.configuration.domain.model.StayOvernightValue
import com.diid.stayflow.configuration.domain.model.StaySurchargeValue
import com.diid.stayflow.configuration.domain.model.SystemFlag
import com.diid.stayflow.configuration.domain.model.TaskSlaValue
import com.diid.stayflow.configuration.domain.model.VatValue
import com.diid.stayflow.configuration.domain.port.outbound.ConfigurationRepository
import com.diid.stayflow.configuration.domain.port.outbound.ConfigurationSnapshot
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalTime

class BusinessPolicyValuesTest {
    @Test fun `housekeeping opts in independently and accepts only a bounded complete schedule`() {
        val key = BusinessPolicyKey.TASK_HOUSEKEEPING
        val defaults = mapOf("scheduled" to false, "intervalDays" to 1, "serviceAt" to "10:00", "inspectionRequired" to false)
        assertEquals(defaults, key.defaultValue.fields())
        assertEquals(defaults + ("inspectionRequired" to true), key.parse(defaults + ("inspectionRequired" to true)).fields())
        listOf(
            defaults + ("intervalDays" to 0),
            defaults + ("intervalDays" to 31),
            defaults + ("intervalDays" to "1"),
            defaults + ("serviceAt" to "24:00"),
            defaults + ("serviceAt" to "10:00:01"),
            defaults - "scheduled",
            defaults + ("unknown" to true),
        ).forEach { assertThrows(ConfigurationFailure::class.java) { key.parse(it) } }
    }

    @Test fun `processing SLA is independent and rejects incomplete or unbounded deadlines`() {
        val key = BusinessPolicyKey.TASK_PROCESSING_SLA
        assertEquals(mapOf("reminderMinutes" to 30, "escalationMinutes" to 60), key.defaultValue.fields())
        val custom = mapOf("reminderMinutes" to 20, "escalationMinutes" to 90)
        assertEquals(custom, key.parse(custom).fields())
        listOf(
            mapOf("reminderMinutes" to 0, "escalationMinutes" to 60),
            mapOf("reminderMinutes" to 60, "escalationMinutes" to 60),
            mapOf("reminderMinutes" to 60, "escalationMinutes" to 10081),
            mapOf("reminderMinutes" to Int.MAX_VALUE, "escalationMinutes" to Int.MAX_VALUE),
            mapOf("reminderMinutes" to 30),
            mapOf("reminderMinutes" to "30", "escalationMinutes" to 60),
            custom + ("unknown" to true),
        ).forEach { fields -> assertThrows(ConfigurationFailure::class.java) { key.parse(fields) } }
        assertEquals(mapOf("reminderMinutes" to 5, "escalationMinutes" to 10), BusinessPolicyKey.TASK_SLA.defaultValue.fields())
    }

    private fun rejects(
        key: BusinessPolicyKey,
        fields: Map<String, Any?>,
        field: String,
        code: String = "CONFIGURATION_INVALID_INPUT",
    ) {
        val failure = assertThrows(ConfigurationFailure::class.java) { key.parse(fields) }
        assertEquals(code, failure.code, "$key $fields")
        assertEquals(field, failure.params["field"], "$key $fields: ${failure.message}")
    }

    private fun defaults(key: BusinessPolicyKey) = key.defaultValue.fields()

    @Test fun `catalog lists task sla first then every PMS key with contract defaults`() {
        assertEquals(
            listOf(
                "task.sla",
                "task.processing_sla",
                "task.manager_alerts",
                "task.housekeeping",
                "stay.check_in_out",
                "stay.overnight",
                "stay.surcharge",
                "booking.hold",
                "booking.deposit",
                "tax.vat",
                "finance.cash_shift_mode",
                "einvoice.config",
                "guest.identity_retention",
                "process.monitoring",
            ),
            ConfigurationKind.BUSINESS_POLICY.keys,
        )
        assertEquals("task.sla", ConfigurationKind.BUSINESS_POLICY.primaryKey)
        assertEquals(listOf("task.sla.reminder_enabled"), ConfigurationKind.SYSTEM_FLAG.keys)
        assertEquals(mapOf("reminderMinutes" to 5, "escalationMinutes" to 10), defaults(BusinessPolicyKey.TASK_SLA))
        assertEquals(mapOf("checkIn" to "14:00", "checkOut" to "12:00"), defaults(BusinessPolicyKey.STAY_CHECK_IN_OUT))
        assertEquals(mapOf("start" to "22:00", "end" to "12:00"), defaults(BusinessPolicyKey.STAY_OVERNIGHT))
        assertEquals(
            listOf(
                "earlyCheckInPerHour" to 100000L,
                "lateCheckOutPerHour" to 100000L,
                "graceMinutes" to 15,
                "roundingBlockMinutes" to 30,
                "halfDayAfterHours" to 3,
                "fullDayAfterHours" to 6,
                "extensionRequiredAfterHours" to 24,
                "halfDayPercent" to 50,
                "fullDayPercent" to 100,
                "autoApplyToFolio" to false,
            ),
            defaults(BusinessPolicyKey.STAY_SURCHARGE).toList(),
        )
        assertEquals(mapOf("holdMinutes" to 30), defaults(BusinessPolicyKey.BOOKING_HOLD))
        assertEquals(mapOf("enabled" to false, "percent" to 8), defaults(BusinessPolicyKey.TAX_VAT))
        assertEquals(mapOf("mode" to "OFF", "businessDayClosesAt" to "06:00"), defaults(BusinessPolicyKey.FINANCE_CASH_SHIFT_MODE))
        assertEquals(
            listOf(
                "issueMode" to "MANUAL_DRAFT",
                "provider" to null,
                "providerMode" to "SANDBOX",
                "sellerName" to "",
                "sellerTaxCode" to "",
                "sellerAddress" to "",
                "sellerPhone" to "",
                "sellerEmail" to "",
                "sellerBankAccount" to "",
                "sellerBankName" to "",
                "serial" to "",
                "template" to "",
            ),
            defaults(BusinessPolicyKey.EINVOICE_CONFIG).toList(),
        )
        assertEquals(
            mapOf("purgeAfterCheckoutHours" to 24, "unusedDeclarationDays" to 7),
            defaults(BusinessPolicyKey.GUEST_IDENTITY_RETENTION),
        )
    }

    @Test fun `every default round trips through its parser and unknown keys are absent`() {
        for (key in BusinessPolicyKey.entries) {
            assertEquals(key.defaultValue, key.parse(key.defaultValue.fields()), key.key)
            assertEquals(key, key.defaultValue.policyKey)
        }
        assertNull(BusinessPolicyKey.find("stay.unknown"))
        assertThrows(ConfigurationFailure::class.java) { ConfigurationKind.BUSINESS_POLICY.requireKey("task.sla.reminder_enabled") }
    }

    @Test fun `every parser rejects unknown missing and mistyped fields naming the field`() {
        for (key in BusinessPolicyKey.entries - BusinessPolicyKey.TASK_SLA) {
            val fields = defaults(key)
            rejects(key, fields + ("extra" to 1), "extra")
            val first = fields.keys.first()
            rejects(key, fields - first, first)
            rejects(key, fields + (first to listOf(1)), first)
            rejects(key, fields + (first to mapOf("a" to 1)), first)
        }
        // task.sla keeps its original exact-shape error for byte compatibility.
        rejects(BusinessPolicyKey.TASK_SLA, mapOf("reminderMinutes" to 2), "value")
        rejects(BusinessPolicyKey.TASK_SLA, mapOf("reminderMinutes" to 2, "escalationMinutes" to 7, "x" to 1), "value")
        rejects(BusinessPolicyKey.TASK_SLA, mapOf("reminderMinutes" to "2", "escalationMinutes" to 7), "reminderMinutes")
        rejects(
            BusinessPolicyKey.TASK_SLA,
            mapOf<String, Any>("reminderMinutes" to 2, "escalationMinutes" to 2147483648L),
            "escalationMinutes",
        )
        assertEquals(
            "CONFIGURATION_SLA_INVALID",
            assertThrows(ConfigurationFailure::class.java) {
                BusinessPolicyKey.TASK_SLA.parse(mapOf("reminderMinutes" to 7, "escalationMinutes" to 7))
            }.code,
        )
    }

    @Test fun `check-in and check-out times must be strict HH mm`() {
        val key = BusinessPolicyKey.STAY_CHECK_IN_OUT
        assertEquals(
            StayCheckInOutValue(LocalTime.of(0, 0), LocalTime.of(23, 59)),
            key.parse(
                mapOf(
                    "checkIn" to "00:00",
                    "checkOut" to "23:59",
                ),
            ),
        )
        for (bad in listOf("24:00", "7:00", "07:60", "07:00:00", " 07:00", "0700", "", null, 700)) {
            rejects(key, mapOf("checkIn" to bad, "checkOut" to "12:00"), "checkIn")
        }
        assertThrows(ConfigurationFailure::class.java) { StayCheckInOutValue(LocalTime.of(14, 0, 1), LocalTime.NOON) }
    }

    @Test fun `the overnight window starts in the evening and ends the next day`() {
        val key = BusinessPolicyKey.STAY_OVERNIGHT
        assertEquals(StayOvernightValue(LocalTime.of(20, 0), LocalTime.of(9, 30)), key.parse(mapOf("start" to "20:00", "end" to "09:30")))
        assertEquals(StayOvernightValue(LocalTime.of(23, 59), LocalTime.of(23, 58)), key.parse(mapOf("start" to "23:59", "end" to "23:58")))
        for (bad in listOf("24:00", "7:00", "", null)) rejects(key, mapOf("start" to bad, "end" to "12:00"), "start")
        // The end falls on the next day, so it must come before the start on the clock.
        rejects(key, mapOf("start" to "22:00", "end" to "22:00"), "end")
        rejects(key, mapOf("start" to "08:00", "end" to "12:00"), "end")
    }

    @Test fun `surcharge enforces money minute percent bounds and ordered tiers`() {
        val key = BusinessPolicyKey.STAY_SURCHARGE
        val base = defaults(key)
        val edge =
            key.parse(
                base +
                    mapOf(
                        "earlyCheckInPerHour" to 0,
                        "lateCheckOutPerHour" to 100_000_000,
                        "graceMinutes" to 0,
                        "halfDayPercent" to 0,
                        "fullDayPercent" to 100,
                        "fullDayAfterHours" to 24,
                    ),
            ) as StaySurchargeValue
        assertEquals(100_000_000L, edge.lateCheckOutPerHour)
        assertEquals(24, edge.extensionRequiredAfterHours)
        val invalid =
            listOf(
                "earlyCheckInPerHour" to -1,
                "earlyCheckInPerHour" to 100_000_001,
                "lateCheckOutPerHour" to 1.5,
                "lateCheckOutPerHour" to "1000",
                "graceMinutes" to -1,
                "graceMinutes" to 1441,
                "roundingBlockMinutes" to 0,
                "halfDayAfterHours" to 0,
                "extensionRequiredAfterHours" to 721,
                "halfDayPercent" to 101,
                "fullDayPercent" to -1,
                "autoApplyToFolio" to "false",
                "autoApplyToFolio" to null,
            )
        for ((field, value) in invalid) rejects(key, base + (field to value), field)
        rejects(key, base + ("halfDayAfterHours" to 6), "fullDayAfterHours")
        rejects(key, base + ("fullDayAfterHours" to 25), "extensionRequiredAfterHours")
        rejects(key, base + ("lateCheckOutPerHour" to BigDecimal.ONE), "lateCheckOutPerHour")
    }

    @Test fun `hold vat cash shift and retention validate their ranges`() {
        val hold = BusinessPolicyKey.BOOKING_HOLD
        assertEquals(BookingHoldValue(1440), hold.parse(mapOf("holdMinutes" to 1440)))
        for ((field, value) in listOf("holdMinutes" to 0, "holdMinutes" to 1441)) {
            rejects(hold, defaults(hold) + (field to value), field)
        }
        // B36: no-shows follow the business-day close, so the old hour count is an unknown field now.
        rejects(hold, defaults(hold) + ("noShowAfterHours" to 6), "noShowAfterHours")

        val deposit = BusinessPolicyKey.BOOKING_DEPOSIT
        assertEquals(mapOf("enabled" to true, "percent" to 25), defaults(deposit))
        for (percent in listOf(0, 100)) {
            assertEquals(BookingDepositValue(false, percent), deposit.parse(mapOf("enabled" to false, "percent" to percent)))
        }
        for (value in listOf(-1, 101, 2.5, "25", null)) rejects(deposit, mapOf("enabled" to true, "percent" to value), "percent")
        rejects(deposit, mapOf("enabled" to "yes", "percent" to 25), "enabled")
        rejects(deposit, mapOf("percent" to 25), "enabled")

        val vat = BusinessPolicyKey.TAX_VAT
        assertEquals(VatValue(true, 10), vat.parse(mapOf("enabled" to true, "percent" to 10)))
        assertEquals(VatValue(true, 0), vat.parse(mapOf("enabled" to true, "percent" to 0)))
        for (value in listOf(-1, 101, 8.5, "8", null)) rejects(vat, mapOf("enabled" to true, "percent" to value), "percent")

        val cash = BusinessPolicyKey.FINANCE_CASH_SHIFT_MODE
        val sixAm = LocalTime.of(6, 0)
        for (mode in CashShiftMode.entries) {
            assertEquals(CashShiftModeValue(mode, sixAm), cash.parse(mapOf("mode" to mode.name, "businessDayClosesAt" to "06:00")))
        }
        val badModes = listOf("daily", "WEEKLY", "", null, 1)
        for (value in badModes) {
            rejects(cash, mapOf("mode" to value, "businessDayClosesAt" to "06:00"), "mode")
        }
        // The cash day closes the next morning: midnight up to 11:59, whole minutes only.
        for (time in listOf(LocalTime.MIDNIGHT, LocalTime.of(11, 59))) {
            val value = mapOf("mode" to "DAILY", "businessDayClosesAt" to time.toString())
            assertEquals(CashShiftModeValue(CashShiftMode.DAILY, time), cash.parse(value))
        }
        for (value in listOf("12:00", "23:00", "6:00", "06:00:00", null, 360)) {
            rejects(cash, mapOf("mode" to "DAILY", "businessDayClosesAt" to value), "businessDayClosesAt")
        }
        rejects(cash, mapOf("mode" to "DAILY"), "businessDayClosesAt")

        val retention = BusinessPolicyKey.GUEST_IDENTITY_RETENTION
        assertEquals(
            IdentityRetentionValue(720, 365),
            retention.parse(
                mapOf(
                    "purgeAfterCheckoutHours" to 720,
                    "unusedDeclarationDays" to 365,
                ),
            ),
        )
        for ((field, value) in listOf(
            "purgeAfterCheckoutHours" to 0,
            "purgeAfterCheckoutHours" to 721,
            "unusedDeclarationDays" to 0,
            "unusedDeclarationDays" to 366,
        )) {
            rejects(retention, defaults(retention) + (field to value), field)
        }
    }

    @Test fun `einvoice config trims text and validates enums lengths tax code phone and email`() {
        val key = BusinessPolicyKey.EINVOICE_CONFIG
        val parsed =
            key.parse(
                defaults(key) +
                    mapOf(
                        "issueMode" to "PROVIDER_API",
                        "provider" to "MISA",
                        "providerMode" to "PRODUCTION",
                        "sellerName" to "  Khách sạn A  ",
                        "sellerTaxCode" to "0101234567-001",
                        "sellerPhone" to "+84 (24) 3825-1234",
                        "sellerEmail" to " billing@hotel.vn ",
                        "serial" to "1C26TYY",
                    ),
            ) as EinvoiceConfigValue
        assertEquals(EinvoiceIssueMode.PROVIDER_API, parsed.issueMode)
        assertEquals(EinvoiceProvider.MISA, parsed.provider)
        assertEquals(EinvoiceProviderMode.PRODUCTION, parsed.providerMode)
        assertEquals("Khách sạn A", parsed.sellerName)
        assertEquals("billing@hotel.vn", parsed.sellerEmail)
        val invalid =
            listOf(
                "issueMode" to "AUTO",
                "issueMode" to null,
                "provider" to "VNPT",
                "provider" to "",
                "providerMode" to "sandbox",
                "sellerName" to "x".repeat(401),
                "sellerName" to null,
                "sellerName" to 1,
                "sellerTaxCode" to "01012345AB",
                "sellerTaxCode" to "0".repeat(15),
                "sellerAddress" to "x".repeat(501),
                "sellerPhone" to "call me",
                "sellerEmail" to "not-an-email",
                "sellerBankAccount" to "1".repeat(51),
                "sellerBankName" to "line\nbreak",
                "serial" to "x".repeat(21),
                "template" to "x".repeat(21),
            )
        for ((field, value) in invalid) rejects(key, defaults(key) + (field to value), field)
    }

    @Test fun `policy aggregate binds its key to the value type`() {
        val now = Instant.parse("2026-09-25T00:00:00Z")
        val policy = BusinessPolicy.create("p", "hotel", VatValue.DEFAULT, now)
        assertEquals("tax.vat", policy.key)
        assertEquals(VatValue(true, 10), policy.update(VatValue(true, 10), now).value)
        assertThrows(ConfigurationFailure::class.java) { policy.update(TaskSlaValue.DEFAULT, now) }
    }

    @Test fun `PMS reader resolves stored values over defaults and wraps storage failures`() {
        val now = Instant.parse("2026-09-25T00:00:00Z")
        var failure: RuntimeException? = null
        var stored =
            listOf(
                BusinessPolicy.create("hold", "hotel", BookingHoldValue(45), now),
                BusinessPolicy.create("vat", "hotel", VatValue(true, 10), now),
            )
        val repository =
            object : ConfigurationRepository {
                override fun snapshot(accommodationId: String): ConfigurationSnapshot {
                    failure?.let { throw it }
                    return ConfigurationSnapshot(stored, null)
                }

                override fun save(policy: BusinessPolicy) = error("unused")

                override fun save(flag: SystemFlag) = error("unused")

                override fun delete(policy: BusinessPolicy) = error("unused")

                override fun delete(flag: SystemFlag) = error("unused")
            }
        val work =
            object : ConfigurationUnitOfWork {
                override fun <T> execute(block: () -> T): T = block()
            }
        val reader = ReadPmsPoliciesService(work, repository)
        val result = reader.execute("hotel")
        assertEquals(45, result.bookingHold.holdMinutes)
        assertEquals(10, result.vat.percent)
        assertEquals(LocalTime.of(14, 0), result.stayCheckInOut.checkIn)
        assertEquals(LocalTime.NOON, result.stayCheckInOut.checkOut)
        assertEquals(LocalTime.of(22, 0), result.stayOvernight.start)
        assertEquals(LocalTime.NOON, result.stayOvernight.end)
        assertEquals(100_000L, result.staySurcharge.earlyCheckInPerHour)
        assertEquals("OFF", result.cashShiftMode.mode)
        assertEquals(LocalTime.of(6, 0), result.cashShiftMode.businessDayClosesAt)
        assertEquals("MANUAL_DRAFT", result.einvoiceConfig.issueMode)
        assertNull(result.einvoiceConfig.provider)
        assertEquals(24, result.identityRetention.purgeAfterCheckoutHours)
        // The new default must never rewrite an explicitly configured hotel.
        for (mode in listOf(CashShiftMode.DAILY, CashShiftMode.HANDOVER)) {
            stored = stored.filter { it.key != "finance.cash_shift_mode" } +
                BusinessPolicy.create("cash", "hotel", CashShiftModeValue(mode, LocalTime.of(4, 30)), now)
            val configured = reader.execute("hotel").cashShiftMode
            assertEquals(mode.name, configured.mode)
            assertEquals(LocalTime.of(4, 30), configured.businessDayClosesAt)
        }
        failure = IllegalStateException("database unavailable")
        assertSame(failure, assertThrows(PmsPoliciesUnavailable::class.java) { reader.execute("hotel") }.cause)
    }
}
