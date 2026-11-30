package com.diid.stayflow.authentication.adapter.outbound.persistence.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant

/** Links an Agency account, whose profile the Agency context owns, to the login identity holding its password. */
@Entity
@Table(name = "auth_agency_credentials")
open class AgencyCredentialJpaEntity(
    @field:Id @field:Column(name = "agency_account_id", columnDefinition = "text") open var agencyAccountId: String = "",
    @field:Column(name = "login_identity_id", columnDefinition = "text") open var loginIdentityId: String = "",
    @field:Column(name = "created_at") open var createdAt: Instant = Instant.EPOCH,
    @field:Column(name = "updated_at") open var updatedAt: Instant = Instant.EPOCH,
)
