package com.diid.stayflow.guest

import com.diid.stayflow.guest.domain.exception.GuestFailure
import com.diid.stayflow.guest.domain.model.AgeGroup
import com.diid.stayflow.guest.domain.model.CheckinGroup
import com.diid.stayflow.guest.domain.model.CheckinGroupStatus
import com.diid.stayflow.guest.domain.model.Gender
import com.diid.stayflow.guest.domain.model.GuestSource
import com.diid.stayflow.guest.domain.model.IdentityRole
import com.diid.stayflow.guest.domain.model.OtaSource
import com.diid.stayflow.guest.domain.model.PersonDraft
import com.diid.stayflow.guest.domain.model.RoomPreference
import com.diid.stayflow.guest.domain.model.StayPurpose
import com.diid.stayflow.guest.domain.service.CheckinGroupRules
import com.diid.stayflow.guest.domain.service.GuestCodes
import com.diid.stayflow.guest.domain.service.GuestProfileRules
import com.diid.stayflow.guest.domain.service.IdentityMerge
import com.diid.stayflow.guest.domain.service.PersonRules
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.function.Executable
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

class GuestDomainTest {
    private val profiles = GuestProfileRules()
    private val people = PersonRules(profiles)
    private val groups = CheckinGroupRules()
    private val today = LocalDate.parse("2026-09-06")
    private val now = Instant.parse("2026-09-06T05:00:00Z")
    private val zone = ZoneId.of("Asia/Ho_Chi_Minh")

    private fun draft(
        fullName: String? = "Nguyen Van A",
        dateOfBirth: String? = "1990-01-02",
        documentType: String? = null,
        documentNumber: String? = "012345678901",
        nationality: String? = "vn",
        gender: String? = "male",
        address: String? = "12 Tran Phu, Da Nang",
        phone: String? = null,
    ) = PersonDraft(fullName, dateOfBirth, documentType, documentNumber, phone, null, address, null, gender, nationality)

    private fun failure(block: () -> Unit): GuestFailure = assertThrows(GuestFailure::class.java, Executable(block))

    private fun group(
        id: String = "g1",
        status: CheckinGroupStatus = CheckinGroupStatus.SUBMITTED,
        expiresAt: Instant = now.plusSeconds(3600),
    ) = CheckinGroup(
        id,
        "hotel-a",
        "ABC123",
        today,
        today.plusDays(1),
        StayPurpose.LEISURE,
        RoomPreference.STANDARD,
        OtaSource.NOT_ONLINE,
        status,
        "hash",
        expiresAt,
        now,
        now,
    )

    @Test fun `profile rules normalize contact fields and tags`() {
        assertEquals("Tran Thi B", profiles.fullName("  Tran   Thi\tB "))
        assertEquals("+84901234567", profiles.phone(" +84 901 234 567 "))
        assertEquals("guest@example.com", profiles.email(" Guest@Example.COM "))
        assertEquals("VN", profiles.nationality(" vn "))
        assertEquals(GuestSource.DIRECT, profiles.source(null))
        assertEquals(listOf("VIP", "RETURNING"), profiles.tags(listOf(" vip ", "VIP", "returning")))
        assertNull(profiles.note("   "))
    }

    @Test fun `text search ignores case marks spacing and word order`() {
        val match = GuestProfileRules.Companion::matchesText
        for (query in listOf("NGUYEN VAN DUC", "duc nguyen", "  Đức  nguyễn ", "van d", "nguyễn")) {
            assertTrue(match("Nguyễn Văn Đức", query), query)
        }
        assertTrue(match("DUC NGUYEN", "Nguyễn Đức"))
        for (query in listOf("nguyen van dung", "tran", "   ", "")) {
            assertFalse(match("Nguyễn Văn Đức", query), query)
        }
        assertFalse(match(null, "duc"))
        assertFalse(match("   ", "duc"))
        assertTrue(match("BK26-0001", "bk26"))
        assertTrue(match("guest@example.test", "EXAMPLE"))
    }

    @Test fun `profile rules reject values outside the contract`() {
        assertEquals("fullName", failure { profiles.fullName("A") }.params["field"])
        assertEquals("email", failure { profiles.email("not-an-email") }.params["field"])
        assertEquals("nationality", failure { profiles.nationality("VNM") }.params["field"])
        assertEquals("source", failure { profiles.source("TIKTOK") }.params["field"])
        assertEquals("tags", failure { profiles.tags(List(21) { "T$it" }) }.params["field"])
        assertEquals("note", failure { profiles.note("x".repeat(501)) }.params["field"])
    }

    @Test fun `vietnamese adults present a citizen card and children default to the child age group`() {
        val adult = people.validate(draft(), IdentityRole.REPRESENTATIVE, today, "representative")
        assertEquals(AgeGroup.ADULT, adult.ageGroup)
        assertEquals("cccd", adult.data.documentType)
        assertEquals("VN", adult.nationality)
        assertEquals(Gender.MALE, adult.gender)
        assertEquals(1990, adult.birthYear)

        val child = people.validate(draft(dateOfBirth = "2020-05-01", documentNumber = null), IdentityRole.MEMBER, today, "people[1]")
        assertEquals(AgeGroup.CHILD, child.ageGroup)
        assertNull(child.documentKey)

        val foreigner = people.validate(draft(documentNumber = " c1234 567 ", nationality = "fr"), IdentityRole.MEMBER, today, "p")
        assertEquals("passport", foreigner.data.documentType)
        assertEquals("C1234567", foreigner.data.documentNumber)
    }

    @Test fun `a newborn may be declared on the birth date but not before birth`() {
        val newborn = draft(dateOfBirth = today.toString(), documentNumber = null)
        assertEquals(AgeGroup.CHILD, people.validate(newborn, IdentityRole.MEMBER, today, "p").ageGroup)
        assertEquals(
            "p.dateOfBirth",
            failure {
                people.validate(draft(dateOfBirth = today.plusDays(1).toString(), documentNumber = null), IdentityRole.MEMBER, today, "p")
            }.params["field"],
        )
    }

    @Test fun `person rules name the field that breaks the contract`() {
        assertEquals(
            "r.fullName",
            failure { people.validate(draft(fullName = "Agent 007"), IdentityRole.MEMBER, today, "r") }.params["field"],
        )
        assertEquals(
            "r.dateOfBirth",
            failure { people.validate(draft(dateOfBirth = "2027-01-01"), IdentityRole.MEMBER, today, "r") }.params["field"],
        )
        assertEquals(
            AgeGroup.CHILD,
            people.validate(draft(dateOfBirth = "2015-01-01"), IdentityRole.REPRESENTATIVE, today, "r").ageGroup,
        )
        assertEquals(
            "r.documentNumber",
            failure { people.validate(draft(documentNumber = null), IdentityRole.MEMBER, today, "r") }.params["field"],
        )
        assertEquals(
            "r.documentNumber",
            failure { people.validate(draft(documentNumber = "12345"), IdentityRole.MEMBER, today, "r") }.params["field"],
        )
        assertEquals(
            "r.documentType",
            failure { people.validate(draft(documentType = "cccd", nationality = "fr"), IdentityRole.MEMBER, today, "r") }.params["field"],
        )
        assertEquals("r.address", failure { people.validate(draft(address = "abc"), IdentityRole.MEMBER, today, "r") }.params["field"])
        assertEquals("r.gender", failure { people.validate(draft(gender = "MALE"), IdentityRole.MEMBER, today, "r") }.params["field"])
    }

    @Test fun `the age group follows the birth date and a contradicting one is refused`() {
        // CI-02: today is 2026-09-06, so a 2020 birth date is a child whatever the desk typed.
        val child = draft(dateOfBirth = "2020-05-01", documentNumber = null)
        assertEquals(AgeGroup.CHILD, people.validate(child, IdentityRole.MEMBER, today, "p", AgeGroup.CHILD).ageGroup)
        assertEquals("p.ageGroup", failure { people.validate(child, IdentityRole.MEMBER, today, "p", AgeGroup.ADULT) }.params["field"])
        assertEquals("p.ageGroup", failure { people.validate(draft(), IdentityRole.MEMBER, today, "p", AgeGroup.CHILD) }.params["field"])
        assertEquals(AgeGroup.ADULT, people.validate(draft(), IdentityRole.MEMBER, today, "p", AgeGroup.ADULT).ageGroup)
    }

    @Test fun `a document is required from 14 while the child age stays under 12`() {
        // CI-04: a 13-year-old is priced as an adult yet holds no identity card yet (Luật Căn cước 2023).
        val thirteen = people.validate(draft(dateOfBirth = "2013-01-01", documentNumber = null), IdentityRole.MEMBER, today, "p")
        assertEquals(AgeGroup.ADULT, thirteen.ageGroup)
        assertNull(thirteen.documentKey)
        assertEquals(
            "p.documentNumber",
            failure {
                people.validate(draft(dateOfBirth = "2012-01-01", documentNumber = null), IdentityRole.MEMBER, today, "p")
            }.params["field"],
        )
    }

    @Test fun `vietnamese citizens may present a passport and foreigners only a passport`() {
        // CI-03: TT 55/2021/TT-BCA takes a citizen's passport for the residence notice.
        val citizen = people.validate(draft(documentType = "passport", documentNumber = "c1234567"), IdentityRole.MEMBER, today, "p")
        assertEquals("passport", citizen.data.documentType)
        assertEquals("C1234567", citizen.data.documentNumber)
        assertEquals("VN", citizen.nationality)
        assertEquals(
            "p.documentNumber",
            failure { people.validate(draft(documentType = "passport", documentNumber = "C123"), IdentityRole.MEMBER, today, "p") }
                .params["field"],
        )
        assertEquals(
            "p.documentNumber",
            failure { people.validate(draft(documentType = "cccd", documentNumber = "C1234567"), IdentityRole.MEMBER, today, "p") }
                .params["field"],
        )
    }

    @Test fun `stay purpose belongs to the sealed visit and preserves unknown legacy values without guessing`() {
        val typed = draft().copy(stayPurpose = "medical_treatment")
        assertEquals("medical_treatment", people.validate(typed, IdentityRole.MEMBER, today, "p").data.stayPurpose)
        assertNull(people.validate(draft(), IdentityRole.MEMBER, today, "p").data.stayPurpose)
        assertEquals(
            "p.stayPurpose",
            failure { people.validate(typed.copy(stayPurpose = "unsupported"), IdentityRole.MEMBER, today, "p") }.params["field"],
        )
    }

    @Test fun `other stay purpose requires a normalized detailed reason while legacy omissions can remain unknown`() {
        val typed = draft().copy(stayPurpose = "other", stayPurposeDetail = "  Tham gia   sự kiện cộng đồng  ")
        assertEquals("Tham gia sự kiện cộng đồng", people.validate(typed, IdentityRole.MEMBER, today, "p").data.stayPurposeDetail)
        for (detail in listOf(null, "   ", "a".repeat(501), "invalid\u0000reason")) {
            assertEquals(
                "p.stayPurposeDetail",
                failure {
                    people.validate(typed.copy(stayPurposeDetail = detail), IdentityRole.MEMBER, today, "p")
                }.params["field"],
            )
        }
        assertEquals(
            "p.stayPurposeDetail",
            failure {
                people.validate(typed.copy(stayPurpose = "business"), IdentityRole.MEMBER, today, "p")
            }.params["field"],
        )
        assertNull(
            people
                .validate(
                    typed.copy(stayPurposeDetail = null),
                    IdentityRole.MEMBER,
                    today,
                    "p",
                    requirePurposeDetail = false,
                ).data.stayPurposeDetail,
        )
    }

    @Test fun `seven citizen document types keep their identifiers and reject unsupported types`() {
        val examples =
            mapOf(
                "cccd" to "001190012345",
                "cmnd" to "123456789",
                "driving_license" to "DL/123",
                "passport" to "C1234567",
                "birth_certificate" to "01/KS",
                "health_insurance" to "DN1234567890123",
                "personal_identifier_notice" to "001126012345",
            )
        assertEquals(PersonRules.VIETNAM_DOCUMENT_TYPES.toSet(), examples.keys)
        examples.forEach { (type, number) ->
            val person = people.validate(draft(documentType = type, documentNumber = number), IdentityRole.MEMBER, today, "p")
            assertEquals(type, person.data.documentType)
            assertEquals(number, person.data.documentNumber)
        }
        assertEquals(
            "p.documentType",
            failure {
                people.validate(draft(documentType = "unsupported"), IdentityRole.MEMBER, today, "p")
            }.params["field"],
        )
        assertEquals(
            "p.documentNumber",
            failure {
                people.validate(
                    draft(documentType = "personal_identifier_notice", documentNumber = "123456789"),
                    IdentityRole.MEMBER,
                    today,
                    "p",
                )
            }.params["field"],
        )
    }

    @Test fun `people with the same document merge and conflicting values name the field`() {
        val first = people.validate(draft(phone = null), IdentityRole.MEMBER, today, "a")
        val second = people.validate(draft(phone = "0901234567", gender = null), IdentityRole.REPRESENTATIVE, today, "b")
        val other = people.validate(draft(documentNumber = "987654321"), IdentityRole.MEMBER, today, "c")
        val merged = IdentityMerge().merge(listOf(first, second, other))
        assertEquals(listOf(0, 0, 1), merged.positions)
        assertEquals(IdentityRole.REPRESENTATIVE, merged.people[0].role)
        assertEquals("0901234567", merged.people[0].data.phone)
        assertEquals(Gender.MALE, merged.people[0].gender)

        val conflicting = people.validate(draft(fullName = "Nguyen Van C"), IdentityRole.MEMBER, today, "d")
        val failure = failure { IdentityMerge().merge(listOf(first, conflicting)) }
        assertEquals("GUEST_DUPLICATE_IDENTITY", failure.code)
        assertEquals("fullName", failure.params["conflictField"])
    }

    @Test fun `group expiry is the earlier of the day after check-out and the unused window`() {
        val short = groups.expiry(today, today.plusDays(2), today, zone, now, 7)
        assertEquals(Instant.parse("2026-09-08T17:00:00Z"), short)
        val long = groups.expiry(today.plusDays(1), today.plusDays(30), today, zone, now, 7)
        assertEquals(now.plusSeconds(7 * 86_400), long)
        assertEquals("checkInDate", failure { groups.expiry(today.minusDays(1), today, today, zone, now, 7) }.params["field"])
        assertEquals("checkOutDate", failure { groups.expiry(today, today, today, zone, now, 7) }.params["field"])
        val tooFar = failure { groups.expiry(today.plusDays(8), today.plusDays(9), today, zone, now, 7) }
        assertEquals("checkInDate", tooFar.params["field"])
        // The guest page shows how far ahead this accommodation accepts a declaration.
        assertEquals(7, tooFar.params["maxDays"])
        assertFalse(failure { groups.expiry(today.minusDays(1), today, today, zone, now, 7) }.params.containsKey("maxDays"))
    }

    @Test fun `group lifecycle refuses closed groups and keeps markUsed idempotent`() {
        val open = group()
        assertEquals("GUEST_CHECKIN_GROUP_CLOSED", failure { groups.requireOpen(group(expiresAt = now), now) }.code)
        val used = groups.markUsed(open, now)
        assertEquals(CheckinGroupStatus.USED, used.status)
        assertNull(used.tokenHash)
        assertSame(used, groups.markUsed(used, now))
        val expired = groups.expire(open, now)
        assertEquals(CheckinGroupStatus.EXPIRED, expired.status)
        assertNull(expired.tokenHash)
        assertFalse(expired.open(now))
    }

    @Test fun `wire enums accept only contract values`() {
        assertEquals(StayPurpose.TOUR_GROUP, groups.purpose("tour_group"))
        assertEquals("purpose", failure { groups.purpose("TOUR_GROUP") }.params["field"])
        assertEquals(OtaSource.BOOKING_COM, groups.otaSource("booking_com"))
        assertTrue(runCatching { groups.roomPreference("penthouse") }.isFailure)
    }

    @Test fun `optional booking channels preserve unknown and reject malformed provided values`() {
        assertNull(groups.otaSource(null))
        assertEquals(OtaSource.NOT_ONLINE, groups.otaSource("not_online"))
        assertEquals(OtaSource.OTHER, groups.otaSource("other"))
        for (value in listOf("", " ", "BOOKING_COM", "unknown")) {
            assertEquals("otaSource", failure { groups.otaSource(value) }.params["field"])
        }
    }

    @Test fun `guest codes continue the yearly sequence`() {
        assertEquals("G26-", GuestCodes.prefix(2026))
        assertEquals("G26-0001", GuestCodes.next(2026, null))
        assertEquals("G26-0043", GuestCodes.next(2026, 42))
        assertEquals("G26-10000", GuestCodes.next(2026, 9999))
    }
}
