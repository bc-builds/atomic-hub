package app.atomichub

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import android.util.Log
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException

/** Un fallo que se le puede contar tal cual a quien usa la app */
class ErrorUsuario(m: String) : Exception(m)

/** Baja un APK, comprueba que es el publicado y se lo da a Android para que lo instale */
object Instalador {
    private val esperas = ConcurrentHashMap<Int, CompletableFuture<String>>()
    @Volatile private var corte = false
    fun cancelar() { corte = true }

    fun <T> pedir(url: String, f: (HttpURLConnection) -> T): T {
        val c = URL(url).openConnection() as HttpURLConnection
        try {
            c.connectTimeout = 10_000
            c.readTimeout = 30_000
            c.useCaches = false
            return f(c)
        } finally { c.disconnect() }
    }

    fun bajar(c: Context, url: String, sha256: String, avance: (Long) -> Unit): File {
        corte = false
        val f = File(c.cacheDir, "bajada.apk")
        val d = MessageDigest.getInstance("SHA-256")
        try {
            pedir(url) { con ->
                if (con.responseCode != 200) throw ErrorUsuario("GitHub contesta ${con.responseCode} al bajarla. Prueba dentro de un rato.")
                con.inputStream.use { de -> f.outputStream().use { a ->
                    val b = ByteArray(65536)
                    var hecho = 0L
                    var dicho = 0L
                    while (true) {
                        if (corte) throw ErrorUsuario("Cancelada.")
                        val n = de.read(b)
                        if (n < 0) break
                        a.write(b, 0, n); d.update(b, 0, n); hecho += n
                        val t = System.currentTimeMillis()
                        if (t - dicho > 150) { dicho = t; avance(hecho) }
                    }
                } }
            }
            if (d.digest().joinToString("") { "%02x".format(it) } != sha256) throw ErrorUsuario("Lo que ha llegado no es lo publicado, así que no lo instalo. Prueba otra vez.")
            return f
        } catch (e: Exception) { f.delete(); throw e }
    }

    /** Espera a que Android diga cómo ha ido. Casi siempre pregunta antes; al actualizar algo que puso el Hub, puede no hacerlo */
    fun instalar(c: Context, apk: File, paquete: String) {
        val p = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
        p.setAppPackageName(paquete)
        if (Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
        val pi = c.packageManager.packageInstaller
        for (vieja in pi.mySessions) try { pi.abandonSession(vieja.sessionId) } catch (e: SecurityException) { /* ya no es nuestra */ }
        val id = pi.createSession(p)
        val espera = CompletableFuture<String>().also { esperas[id] = it }
        try {
            pi.openSession(id).use { s ->
                s.openWrite("apk", 0, apk.length()).use { a -> apk.inputStream().use { it.copyTo(a) }; s.fsync(a) }
                val marca = PendingIntent.FLAG_UPDATE_CURRENT or if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
                s.commit(PendingIntent.getBroadcast(c, id, Intent(c, Instalacion::class.java), marca).intentSender)
            }
            val fallo = try { espera.get(10, TimeUnit.MINUTES) } catch (e: TimeoutException) { "Android no ha contestado. Prueba otra vez." }
            if (fallo.isNotEmpty()) throw ErrorUsuario(fallo)
        } finally { esperas.remove(id); apk.delete() }
    }

    fun acabar(id: Int, fallo: String) { esperas[id]?.complete(fallo) }
}

/** Lo que va diciendo Android mientras instala */
class Instalacion : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        val id = i.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1)
        val estado = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
        if (estado == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            @Suppress("DEPRECATION") val pregunta = i.getParcelableExtra<Intent>(Intent.EXTRA_INTENT) ?: return
            c.startActivity(pregunta.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            return
        }
        if (estado != PackageInstaller.STATUS_SUCCESS) Log.e("Atomic Hub", "instalar: $estado ${i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)}")
        Instalador.acabar(id, when (estado) {
            PackageInstaller.STATUS_SUCCESS -> ""
            PackageInstaller.STATUS_FAILURE_ABORTED -> "Cancelada."
            PackageInstaller.STATUS_FAILURE_CONFLICT -> "La que tienes está firmada con otra clave. Desinstálala (se pierden sus datos) y ponla desde aquí."
            PackageInstaller.STATUS_FAILURE_STORAGE -> "No queda sitio en el móvil."
            PackageInstaller.STATUS_FAILURE_INCOMPATIBLE -> "No es compatible con este móvil."
            PackageInstaller.STATUS_FAILURE_BLOCKED -> "Android ha bloqueado la instalación."
            else -> "Android no ha podido instalarla."
        })
    }
}
