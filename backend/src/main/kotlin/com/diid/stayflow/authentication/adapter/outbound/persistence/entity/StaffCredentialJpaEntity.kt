package com.diid.stayflow.authentication.adapter.outbound.persistence.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant

/** Links a Staff account, whose profile the Staff context owns, to the login identity holding its password. */
@Entity
@Table(name = "auth_staff_credentials")
open class StaffCredentialJpaEntity(
    @field:Id @field:Column(name = "staff_id", columnDefinition = "text") open var staffId: String = "",
    @field:Column(name = "accommodation_id", columnDefinition = "text") open var accommodationId: String = "",
    @field:Column(name = "login_identity_id", columnDefinition = "text") open var loginIdentityId: String = "",
    @field:Column(name = "created_at") open var createdAt: Instant = Instant.EPOCH,
    @field:Column(name = "updated_at") open var updatedAt: Instant = Instant.EPOCH,
)
