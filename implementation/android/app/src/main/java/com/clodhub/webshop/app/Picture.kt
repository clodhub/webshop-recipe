package com.clodhub.webshop.app

import android.graphics.BitmapFactory
import android.util.Base64
import android.util.LruCache
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.clodhub.theme.ThemeTokens
import java.net.HttpURLConnection
import java.net.URI
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

private val pictures = object : LruCache<String, ImageBitmap>(32 * 1024 * 1024) {
    override fun sizeOf(key: String, value: ImageBitmap): Int = value.width * value.height * 4
}

// A picture from the shop's server or a data: address, or nothing when the shop has none. Pictures say nothing to TalkBack:
// the text beside them does.
@Composable
fun Picture(address: String?, height: Dp, modifier: Modifier = Modifier) {
    if (address == null) return
    val image by produceState(pictures.get(address), address) {
        if (value == null) value = withContext(Dispatchers.IO) { loadPicture(address) }?.also { pictures.put(address, it) }
    }
    Box(modifier.fillMaxWidth().height(height).clip(RoundedCornerShape(ThemeTokens.current.radius.control.dp)).background(Color.surfaceRaised).clearAndSetSemantics {}) {
        image?.let { Image(it, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize()) }
    }
}

// The picture's bytes, made no wider than 1200 pixels.
private fun loadPicture(address: String): ImageBitmap? = try {
    val bytes = if (address.startsWith("data:")) {
        if (!address.substringBefore(",").endsWith(";base64")) null else Base64.decode(address.substringAfter(","), Base64.DEFAULT)
    } else {
        val connection = URI.create(address).toURL().openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = 15_000
            connection.readTimeout = 30_000
            if (connection.responseCode in 200..299) connection.inputStream.use { it.readBytes() } else null
        } finally {
            connection.disconnect()
        }
    }
    bytes?.let {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(it, 0, it.size, bounds)
        var sample = 1
        while (bounds.outWidth / (sample * 2) >= 1200) sample *= 2
        BitmapFactory.decodeByteArray(it, 0, it.size, BitmapFactory.Options().apply { inSampleSize = sample })?.asImageBitmap()
    }
} catch (ignored: Exception) {
    null
}
