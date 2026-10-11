package com.diid.stayflow.shared.testing

import com.diid.stayflow.notification.adapter.outbound.push.SpringPushWakeup
import org.springframework.test.context.TestContext
import org.springframework.test.context.support.AbstractTestExecutionListener
import java.util.concurrent.TimeUnit

/**
 * Test methods must finish their notification producers before returning.
 * Drain real after-commit work before fixture reset and before context teardown.
 */
class PushWorkerTestExecutionListener : AbstractTestExecutionListener() {
    // After test transactions finish (4000), before a dirty context is closed (3000).
    override fun getOrder() = 3500

    override fun beforeTestMethod(testContext: TestContext) = drain(testContext)

    override fun afterTestMethod(testContext: TestContext) = drain(testContext)

    private fun drain(testContext: TestContext) {
        if (!testContext.hasApplicationContext()) return
        testContext.applicationContext
            .getBeansOfType(SpringPushWakeup::class.java)
            .values
            .forEach { it.awaitIdle(30, TimeUnit.SECONDS) }
    }
}
