package expo.modules.audiofocus

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Asks Android to turn other apps' audio down while the app is speaking, and to turn it back up afterwards.
 *
 * The speech library (expo-speech) hands text to the phone's text-to-speech engine and asks for nothing, so without this
 * what happens to the driver's music is up to the engine. "May duck" is what sat-navs ask for: Android 8 and later lowers
 * the other app's volume by itself, and earlier versions tell it to.
 */
class AudioFocusModule : Module() {
  private var request: AudioFocusRequest? = null

  // Nothing to do when focus is lost: a spoken line is a few seconds long and is not restarted.
  private val listener = AudioManager.OnAudioFocusChangeListener { }

  private val audioManager: AudioManager?
    get() = appContext.reactContext?.getSystemService(Context.AUDIO_SERVICE) as? AudioManager

  override fun definition() = ModuleDefinition {
    Name("AudioFocus")

    Function("duckOthers") {
      duck()
    }

    Function("restoreOthers") {
      restore()
    }

    OnDestroy {
      restore()
    }
  }

  @Synchronized
  private fun duck(): Boolean {
    val manager = audioManager ?: return false
    val result = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val focus = request ?: AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
        .setAudioAttributes(
          AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
            .build()
        )
        .setOnAudioFocusChangeListener(listener)
        .build()
        .also { request = it }
      manager.requestAudioFocus(focus)
    } else {
      @Suppress("DEPRECATION")
      manager.requestAudioFocus(
        listener,
        AudioManager.STREAM_MUSIC,
        AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK
      )
    }
    return result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
  }

  @Synchronized
  private fun restore() {
    val manager = audioManager ?: return
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      request?.let(manager::abandonAudioFocusRequest)
      request = null
    } else {
      @Suppress("DEPRECATION")
      manager.abandonAudioFocus(listener)
    }
  }
}
