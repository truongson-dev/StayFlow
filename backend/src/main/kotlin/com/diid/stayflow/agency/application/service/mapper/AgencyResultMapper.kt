package com.diid.stayflow.agency.application.service.mapper

import com.diid.stayflow.agency.application.result.AgencyMemberResult
import com.diid.stayflow.agency.application.result.AgencyOrganizationResult
import com.diid.stayflow.agency.domain.model.AgencyAccount
import com.diid.stayflow.agency.domain.model.AgencyMembership
import com.diid.stayflow.agency.domain.model.AgencyOrganization

fun AgencyOrganization.toResult() = AgencyOrganizationResult(id, name, email, phone, active, createdAt, updatedAt)

fun AgencyMembership.toResult(account: AgencyAccount) =
    AgencyMemberResult(
        id,
        account.id,
        account.name,
        account.email,
        administrator,
        account.active,
        joinedAt,
        role.name,
        account.phone,
        account.updatedAt,
    )
