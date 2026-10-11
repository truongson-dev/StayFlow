package com.diid.stayflow.configuration.domain.port.outbound

import com.diid.stayflow.configuration.domain.model.BusinessPolicy
import com.diid.stayflow.configuration.domain.model.BusinessPolicyKey
import com.diid.stayflow.configuration.domain.model.BusinessPolicyValue
import com.diid.stayflow.configuration.domain.model.SystemFlag

data class ConfigurationSnapshot(
    val businessPolicies: List<BusinessPolicy>,
    val systemFlag: SystemFlag?,
) {
    fun policy(key: BusinessPolicyKey): BusinessPolicy? = businessPolicies.firstOrNull { it.key == key.key }

    /** Stored value, or the catalog default when the accommodation has no row for the key. */
    fun effective(key: BusinessPolicyKey): BusinessPolicyValue = policy(key)?.value ?: key.defaultValue
}

interface ConfigurationRepository {
    /** Every catalog key of both tables is read in a single database statement, including when rows are absent. */
    fun snapshot(accommodationId: String): ConfigurationSnapshot

    fun save(policy: BusinessPolicy)

    fun save(flag: SystemFlag)

    fun delete(policy: BusinessPolicy)

    fun delete(flag: SystemFlag)
}
