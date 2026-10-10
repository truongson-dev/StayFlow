package com.diid.stayflow.guest.domain.model

import java.time.Instant
import java.time.LocalDate

enum class CheckinGroupStatus {
    SUBMITTED,
    USED,
    EXPIRED,
}

enum class StayPurpose(
    val wire: String,
) {
    TOUR_GROUP("tour_group"),
    BUSINESS("business"),
    FAMILY_EVENT("family_event"),
    LEISURE("leisure"),
    STUDY("study"),
    VISITING("visiting"),
    CONFERENCE("conference"),
    VISITING_RELATIVES("visiting_relatives"),
    CHARITY("charity"),
    INTERNATIONAL_ORGANIZATION("international_organization"),
    MARRIAGE("marriage"),
    CONSULATE("consulate"),
    AID("aid"),
    EMBASSY("embassy"),
    SETTLEMENT("settlement"),
    MARKETING("marketing"),
    JOURNALISM("journalism"),
    COMMERCE("commerce"),
    VISA_EXTENSION("visa_extension"),
    OTHER("other"),
    MEDICAL_TREATMENT("medical_treatment"),
    EMPLOYMENT("employment"),
}

enum class RoomPreference(
    val wire: String,
) {
    STANDARD("standard"),
    SUPERIOR("superior"),
    DELUXE("deluxe"),
    FAMILY("family"),
    SUITE("suite"),
}

enum class OtaSource(
    val wire: String,
) {
    BOOKING_COM("booking_com"),
    AGODA("agoda"),
    TRAVELOKA("traveloka"),
    IVIVU("ivivu"),
    VNTRIP("vntrip"),
    EXPEDIA("expedia"),
    AIRBNB("airbnb"),
    TRIP_COM("trip_com"),
    MYTOUR("mytour"),
    KLOOK("klook"),
    GOTADI("gotadi"),
    OTHER("other"),
    NOT_ONLINE("not_online"),
}

/** How a group of several rooms pays: all on one bill, one bill per room, or the stay together and services by room. */
enum class GroupPaymentMode {
    SHARED_ALL,
    SEPARATE,
    SHARED_STAY,
}

data class CheckinGroup(
    val id: String,
    val accommodationId: String,
    val code: String,
    val checkInDate: LocalDate,
    val checkOutDate: LocalDate,
    val purpose: StayPurpose,
    val roomPreference: RoomPreference?,
    val otaSource: OtaSource?,
    val status: CheckinGroupStatus,
    val tokenHash: String?,
    val expiresAt: Instant,
    val createdAt: Instant,
    val updatedAt: Instant,
    val preferredRoomTypeId: String? = null,
    val preferredRoomTypeName: String? = null,
    /** BPMN-04: when the desk first opened the declaration by its code, server time; written once, apart from lifecycle updates. */
    val deskOpenedAt: Instant? = null,
    /** BPMN-04: when reception first corrected a declared person, server time; written once, apart from lifecycle updates. */
    val correctedAt: Instant? = null,
    /** Asked from two guests; the booking reads it at the first room check-in. */
    val paymentMode: GroupPaymentMode? = null,
) {
    /** A submitted declaration remains available to reception until used or expired. */
    fun open(now: Instant): Boolean = status == CheckinGroupStatus.SUBMITTED && now.isBefore(expiresAt)
}
