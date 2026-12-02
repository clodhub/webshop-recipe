package com.clodhub.payments

import java.io.IOException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SimulatedSheetStateTest {
    private val outcomes = mutableListOf<SheetOutcome>()

    @Test
    fun payingSettlesOnceAndReportsOnce() = runTest {
        val answer = CompletableDeferred<SheetOutcome>()
        var settled = 0
        val state = SimulatedSheetState({ settled += 1; answer.await() }, { outcomes += it })
        val first = launch { state.pay() }
        testScheduler.runCurrent()
        assertTrue(state.paying)
        state.pay()
        state.close()
        assertEquals("a second press and a close while paying do nothing", 1, settled)
        answer.complete(SheetOutcome.Completed)
        first.join()
        assertFalse(state.paying)
        assertEquals(listOf<SheetOutcome>(SheetOutcome.Completed), outcomes)
        state.close()
        assertEquals("a finished sheet reports nothing more", 1, outcomes.size)
    }

    @Test
    fun closingWithoutPayingIsCancelledAndPaysNothing() = runTest {
        var settled = 0
        val state = SimulatedSheetState({ settled += 1; SheetOutcome.Completed }, { outcomes += it })
        state.close()
        state.pay()
        assertEquals(0, settled)
        assertEquals(listOf<SheetOutcome>(SheetOutcome.Cancelled), outcomes)
    }

    @Test
    fun aFailedSettlementIsAFailure() = runTest {
        val state = SimulatedSheetState({ throw IOException("No connection") }, { outcomes += it })
        state.pay()
        assertEquals(listOf<SheetOutcome>(SheetOutcome.Failed("No connection")), outcomes)
    }
}
