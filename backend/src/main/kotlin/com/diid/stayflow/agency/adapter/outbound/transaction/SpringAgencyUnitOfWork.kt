package com.diid.stayflow.agency.adapter.outbound.transaction

import com.diid.stayflow.agency.application.port.outbound.AgencyUnitOfWork
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate

class SpringAgencyUnitOfWork(
    manager: PlatformTransactionManager,
) : AgencyUnitOfWork {
    private val transaction = TransactionTemplate(manager)

    override fun <T> execute(block: () -> T): T = transaction.execute { Result.success(block()) }!!.getOrThrow()
}
