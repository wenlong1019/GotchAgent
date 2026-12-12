package app.gotchagent.companion.ui.components

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Dp
import app.gotchagent.companion.R

@Composable
internal fun AppMark(size: Dp, description: String? = null) {
    Box(
        Modifier.size(size).background(colorResource(R.color.gotchagent_teal), RoundedCornerShape(24)),
        contentAlignment = Alignment.Center,
    ) {
        Image(painterResource(R.drawable.ic_launcher_foreground), description, Modifier.requiredSize(size * 1.65f))
    }
}
