package dev.mygo

import android.Manifest
import android.app.ActivityManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.AdaptiveIconDrawable
import android.graphics.drawable.Icon
import android.os.Build
import org.json.JSONObject

/**
 * Android has no island: one notification tells of what came up since the user
 * last had the app open. It has the number and never a name, as the lock screen
 * is for anybody to read.
 */
class IslandPlugin : MyGoPlugin {
    private val app get() = PluginHost.context
    private val shade get() = app.getSystemService(NotificationManager::class.java)
    private val store get() = app.getSharedPreferences("island", Context.MODE_PRIVATE)

    override fun call(method: String, args: JSONObject, reply: PluginReply) {
        if (method != "show") return reply.failure(PluginFailure("UnknownMethod", method))
        val ids = args.optString("key").split(" ").filter { it.isNotEmpty() }.toSet()
        val fresh = ids - store.getStringSet("told", emptySet())!!
        // What is on the list again later is news again.
        store.edit().putStringSet("told", ids).apply()
        when {
            ids.isEmpty() -> shade.cancel(ID)
            inFront() -> {
                shade.cancel(ID)
                if (Build.VERSION.SDK_INT >= 33 && !store.getBoolean("asked", false)) {
                    store.edit().putBoolean("asked", true).apply()
                    PluginHost.requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS)) {}
                }
            }
            // One that was swiped away stays away until something else waits.
            fresh.isNotEmpty() || shade.activeNotifications.any { it.id == ID } -> put(args, fresh.isEmpty())
        }
        reply.success(null)
    }

    private fun inFront(): Boolean {
        val me = ActivityManager.RunningAppProcessInfo()
        ActivityManager.getMyMemoryState(me)
        return PluginHost.activity != null && me.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
    }

    private fun put(args: JSONObject, quietly: Boolean) {
        val name = app.applicationInfo.loadLabel(app.packageManager)
        shade.createNotificationChannel(NotificationChannel(CHANNEL, name, NotificationManager.IMPORTANCE_DEFAULT))
        val open = Intent(app, MyGoActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        shade.notify(ID, Notification.Builder(app, CHANNEL)
            .setSmallIcon(fox())
            .setContentTitle(args.optString("title"))
            .setWhen((args.optDouble("at", 0.0) * 1000).toLong()).setShowWhen(true)
            .setContentIntent(PendingIntent.getActivity(app, ID, open, PendingIntent.FLAG_IMMUTABLE))
            .setOnlyAlertOnce(quietly)
            .setAutoCancel(true)
            .build())
    }

    /** The status bar takes the shape alone: the fox of the app's icon, without its background. */
    private fun fox(): Icon {
        val icon = app.packageManager.getApplicationIcon(app.applicationInfo)
        val size = 96
        val b = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val front = (icon as? AdaptiveIconDrawable)?.foreground ?: icon
        val out = size * 2 / 5 // launchers cut off that much around it, and the fox leaves room
        front.setBounds(-out, -out, size + out, size + out)
        front.draw(Canvas(b))
        return Icon.createWithBitmap(b)
    }

    private companion object {
        const val ID = 1
        const val CHANNEL = "waiting"
    }
}
