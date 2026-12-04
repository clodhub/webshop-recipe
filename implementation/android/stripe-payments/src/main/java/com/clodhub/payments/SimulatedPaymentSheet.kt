package com.clodhub.payments

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.launch

// The simulated sheet's texts, in the app's language.
data class SimulatedSheetTexts(val title: String, val text: String, val pay: String, val close: String)

// What the simulated sheet does: one payment at a time, and each sheet's outcome reported once. settle is the app's call that
// pays the simulated payment (the shop's POST /payments/{id}/simulate).
class SimulatedSheetState(private val settle: suspend () -> SheetOutcome, private val report: (SheetOutcome) -> Unit) {
    var paying by mutableStateOf(false)
        private set
    private var finished = false

    suspend fun pay() {
        if (paying || finished) return
        paying = true
        val outcome = try {
            settle()
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Exception) {
            SheetOutcome.Failed(error.message ?: error.javaClass.simpleName)
        } finally {
            paying = false
        }
        finish(outcome)
    }

    // Closed without paying, as the customer closes Stripe's sheet: the payment stays open to be paid later.
    fun close() {
        if (!paying) finish(SheetOutcome.Cancelled)
    }

    private fun finish(outcome: SheetOutcome) {
        if (finished) return
        finished = true
        report(outcome)
    }
}

// The payment sheet of a shop that is not live yet: it says so, and the customer pays or closes it. No money moves.
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SimulatedPaymentSheet(texts: SimulatedSheetTexts, look: SheetLook, pay: suspend () -> SheetOutcome, onOutcome: (SheetOutcome) -> Unit) {
    val payNow by rememberUpdatedState(pay)
    val report by rememberUpdatedState(onOutcome)
    val state = remember { SimulatedSheetState({ payNow() }, { report(it) }) }
    val scope = rememberCoroutineScope()
    val sheet = rememberModalBottomSheetState(skipPartiallyExpanded = true, confirmValueChange = { !state.paying })
    val colour = { argb: Long -> Color(argb.toInt()) }
    ModalBottomSheet(
        onDismissRequest = state::close, sheetState = sheet, containerColor = colour(look.surface), contentColor = colour(look.onSurface),
        shape = RoundedCornerShape(topStart = look.cornerRadius.dp, topEnd = look.cornerRadius.dp), modifier = Modifier.testTag("simulated-sheet"),
    ) {
        Column(Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 24.dp).padding(bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Text(texts.title, Modifier.semantics { heading() }, fontSize = 20.sp, fontWeight = FontWeight.SemiBold, color = colour(look.onSurface))
            Text(texts.text, fontSize = 15.sp, color = colour(look.subtitle))
            Button(
                onClick = { scope.launch { state.pay() } }, enabled = !state.paying, shape = RoundedCornerShape(look.cornerRadius.dp),
                colors = ButtonDefaults.buttonColors(containerColor = colour(look.primary), contentColor = colour(look.onPrimary)),
                modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp).testTag("simulated-sheet-pay"),
            ) {
                Box(contentAlignment = Alignment.Center) {
                    if (state.paying) CircularProgressIndicator(Modifier.size(22.dp), color = colour(look.onPrimary), strokeWidth = 2.dp) else Text(texts.pay)
                }
            }
            TextButton(onClick = state::close, enabled = !state.paying, modifier = Modifier.fillMaxWidth().testTag("simulated-sheet-close")) {
                Text(texts.close, color = colour(look.primary))
            }
        }
    }
}
