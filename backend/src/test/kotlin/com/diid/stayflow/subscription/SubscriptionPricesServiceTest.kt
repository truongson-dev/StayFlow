package com.diid.stayflow.subscription

import com.diid.stayflow.subscription.application.command.SubscriptionTermDiscount
import com.diid.stayflow.subscription.application.command.UpdateSubscriptionPricesCommand
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionAccess
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionActor
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionUnitOfWork
import com.diid.stayflow.subscription.application.service.SubscriptionPricesService
import com.diid.stayflow.subscription.domain.exception.SubscriptionFailure
import com.diid.stayflow.subscription.domain.model.SubscriptionPlan
import com.diid.stayflow.subscription.domain.model.SubscriptionPlanPrice
import com.diid.stayflow.subscription.domain.port.outbound.SubscriptionRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoMoreInteractions
import org.mockito.Mockito.`when`

class SubscriptionPricesServiceTest {
    private val access = mock(SubscriptionAccess::class.java)
    private val repository = mock(SubscriptionRepository::class.java)
    private val service =
        SubscriptionPricesService(
            object : SubscriptionUnitOfWork {
                override fun <T> execute(block: () -> T): T = block()
            },
            access,
            repository,
        )
    private val pro =
        SubscriptionPlan(
            "pro-v1",
            "PRO",
            "Professional",
            1,
            50,
            20,
            listOf(
                SubscriptionPlanPrice(1, 399000),
                SubscriptionPlanPrice(3, 1137123),
                SubscriptionPlanPrice(6, 2155000),
                SubscriptionPlanPrice(12, 3974000),
            ),
        )

    init {
        `when`(access.current()).thenReturn(SubscriptionActor("ADMIN", "admin"))
        `when`(repository.catalog()).thenReturn(listOf(pro))
    }

    @Test fun `a preview rounds whole terms and a save reuses the preview calculation`() {
        val change =
            UpdateSubscriptionPricesCommand(
                "PRO",
                "pro-v1",
                449000,
                listOf(SubscriptionTermDiscount(3, 500), SubscriptionTermDiscount(6, 1200), SubscriptionTermDiscount(12, 1700)),
            )
        val preview = service.preview(listOf(change)).single()
        assertEquals(listOf(449000L, 1280000L, 2371000L, 4472000L), preview.prices.map { it.amount })
        assertEquals(listOf(null, 500, 1200, 1700), preview.prices.map { it.discountBps })
        verify(repository).catalog()
        verifyNoMoreInteractions(repository)
        assertEquals(preview.prices, service.update(listOf(change)).single().prices)
    }

    @Test fun `changing one legacy discount preserves the exact stored amounts of the other terms`() {
        val preview =
            service
                .preview(listOf(UpdateSubscriptionPricesCommand("PRO", "pro-v1", null, listOf(SubscriptionTermDiscount(6, 1200)))))
                .single()
        assertEquals(listOf(399000L, 1137123L, 2107000L, 3974000L), preview.prices.map { it.amount })
        assertEquals(1200, preview.prices.single { it.months == 6 }.discountBps)
        assertEquals(true, preview.prices.single { it.months == 3 }.estimated)
    }

    @Test fun `changing a legacy monthly amount requires confirmation and discount must be below 100 percent`() {
        assertThrows(SubscriptionFailure::class.java) {
            service.preview(listOf(UpdateSubscriptionPricesCommand("PRO", "pro-v1", 449000, emptyList())))
        }
        assertThrows(SubscriptionFailure::class.java) {
            service.preview(listOf(UpdateSubscriptionPricesCommand("PRO", "pro-v1", null, listOf(SubscriptionTermDiscount(3, 10000)))))
        }
    }

    @Test fun `a stale item rejects the entire batch before saving any version`() {
        val starter = pro.copy(code = "STARTER", versionId = "starter-v1")
        `when`(repository.catalog()).thenReturn(listOf(starter, pro))
        val error =
            assertThrows(SubscriptionFailure::class.java) {
                service.update(
                    listOf(
                        UpdateSubscriptionPricesCommand("STARTER", "starter-v1", null, listOf(SubscriptionTermDiscount(3, 1000))),
                        UpdateSubscriptionPricesCommand("PRO", "pro-v0", null, listOf(SubscriptionTermDiscount(3, 1000))),
                    ),
                )
            }
        assertEquals("SUBSCRIPTION_PLAN_CHANGED", error.code)
        verify(repository).lockCapacity()
        verify(repository).catalog()
        verifyNoMoreInteractions(repository)
    }
}
