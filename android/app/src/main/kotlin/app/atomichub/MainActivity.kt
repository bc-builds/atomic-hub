package app.atomichub

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.util.Log
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.IOException
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/** La lista y qué versión toca lo decide la interfaz (logica/). Aquí solo se lee GitHub y se instala. */
class MainActivity : Activity() {
    private lateinit var web: WebView
    private val hilos = Executors.newCachedThreadPool()
    private val instalando = AtomicBoolean()

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(estado: Bundle?) {
        super.onCreate(estado)
        web = WebView(this).apply {
            setBackgroundColor(0xFF000000.toInt())
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.textZoom = 100
            webViewClient = Cliente()
            addJavascriptInterface(Puente(), "Nativo")
            loadUrl("$ORIGEN/index.html")
        }
        setContentView(web)
    }

    // se vuelve de instalar, de desinstalar o de dar el permiso
    override fun onResume() { super.onResume(); js("window.cambiar && cambiar()") }

    @Deprecated("Basta para una sola pantalla")
    override fun onBackPressed() { moveTaskToBack(true) }

    override fun onDestroy() {
        Instalador.cancelar()
        hilos.shutdown()
        web.destroy()
        super.onDestroy()
    }

    private fun js(codigo: String) = runOnUiThread { if (!isDestroyed) web.evaluateJavascript(codigo, null) }

    /** Sirve la interfaz desde el APK y no deja navegar a ningún otro sitio. */
    private inner class Cliente : WebViewClient() {
        override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest) = true

        override fun shouldInterceptRequest(v: WebView, r: WebResourceRequest): WebResourceResponse? {
            if (r.url.scheme == "data") return null // los logos de las apps nuevas
            val archivo = r.url.path.orEmpty().removePrefix("/")
            val tipo = when (archivo.substringAfterLast('.')) {
                "html" -> "text/html"
                "css" -> "text/css"
                "js" -> "text/javascript"
                "svg" -> "image/svg+xml"
                "ttf" -> "font/ttf"
                else -> "application/octet-stream"
            }
            return try {
                if (!r.url.toString().startsWith("$ORIGEN/")) throw IOException()
                WebResourceResponse(tipo, "utf-8", assets.open(archivo))
            } catch (e: IOException) {
                WebResourceResponse("text/plain", "utf-8", 404, "No existe", emptyMap(), ByteArrayInputStream(ByteArray(0)))
            }
        }
    }

    private inner class Puente {
        @JavascriptInterface
        fun pedir(n: Int, que: String, x: String) {
            hilos.execute {
                val r = JSONObject()
                try {
                    r.put("valor", atender(que, JSONObject(x)) ?: JSONObject.NULL)
                } catch (e: Exception) {
                    if (e !is ErrorUsuario) Log.e(TAG, que, e)
                    r.put("error", (e as? ErrorUsuario)?.message
                        ?: if (que == "instalar") "No se ha podido instalar. Revisa tu conexión y el sitio libre, y prueba otra vez." else "Algo ha fallado. Prueba otra vez.")
                }
                js("responder($n, $r)")
            }
        }
    }

    private fun atender(que: String, x: JSONObject): Any? = when (que) {
        "estado" -> JSONObject().put("plataforma", "android").put("version", BuildConfig.VERSION_NAME).put("lista", "")
            .put("abis", JSONArray(Build.SUPPORTED_ABIS.toList())).put("instaladas", instaladas())
        "leer" -> leer(x.getString("de"), x.getString("ruta"))
        "instalar" -> { instalar(x); null }
        "cancelar" -> { Instalador.cancelar(); null }
        "abrir" -> {
            val i = packageManager.getLaunchIntentForPackage(paqueteDe(x.getString("id"))) ?: throw ErrorUsuario("No la encuentro. ¿Sigue instalada?")
            runOnUiThread { startActivity(i) }
            null
        }
        else -> throw ErrorUsuario("No sé hacer eso.")
    }

    /** Todas se llaman app.atomic + su nombre. Si alguna no, se apunta su paquete al instalarla */
    private val apuntes get() = getSharedPreferences("paquetes", MODE_PRIVATE)
    private fun paqueteDe(id: String) = apuntes.getString(id, null) ?: "app.atomic$id"

    private fun instaladas(): JSONObject {
        val r = JSONObject()
        val raros = apuntes.all.entries.associate { it.value as String to it.key }
        for (p in packageManager.getInstalledPackages(0)) {
            val id = raros[p.packageName] ?: p.packageName.takeIf { it.startsWith("app.atomic") }?.removePrefix("app.atomic") ?: continue
            if (id.isNotEmpty() && p.packageName != packageName) r.put(id, p.versionName ?: continue)
        }
        return r
    }

    private fun leer(de: String, ruta: String): JSONObject {
        val vale = if (de == "api") Regex("(users/bc-builds/repos|repos/bc-builds/atomic-[\\w.-]+/releases)\\?[\\w=&]+", RegexOption.IGNORE_CASE) else Regex("bc-builds/atomic-[\\w.-]+(/[\\w.-]+)+", RegexOption.IGNORE_CASE)
        if (!vale.matches(ruta) || ".." in ruta) throw IOException("Dirección rara: $ruta")
        return Instalador.pedir((if (de == "api") "https://api.github.com/" else "https://raw.githubusercontent.com/") + ruta) { c ->
            val codigo = c.responseCode
            val texto = (if (codigo < 400) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() }.orEmpty()
            JSONObject().put("codigo", codigo).put("texto", texto).apply { c.getHeaderField("x-ratelimit-reset")?.toLongOrNull()?.let { put("hasta", it) } }
        }
    }

    private fun instalar(x: JSONObject) {
        val id = x.getString("id")
        val url = x.getString("url")
        val total = x.getLong("bytes")
        if (!url.startsWith("https://github.com/bc-builds/atomic-") || ".." in url) throw IOException("Descarga rara: $url")
        if (!packageManager.canRequestPackageInstalls()) {
            runOnUiThread { startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.fromParts("package", packageName, null))) }
            throw ErrorUsuario("Android pide permiso la primera vez: activa «Permitir de esta fuente» para Atomic Hub, vuelve y prueba otra vez.")
        }
        if (!instalando.compareAndSet(false, true)) throw ErrorUsuario("Ya hay otra instalándose.")
        fun di(fase: String, hecho: Long) = js("window.avanzar && avanzar(${JSONObject().put("id", id).put("fase", fase).put("hecho", hecho).put("total", total)})")
        pantallaEncendida(true)
        try {
            val apk = Instalador.bajar(applicationContext, url, x.getString("sha256")) { di("bajar", it) }
            val paquete = packageManager.getPackageArchiveInfo(apk.path, 0)?.packageName ?: throw ErrorUsuario("El APK no se puede leer. Prueba otra vez.")
            if (id == "hub" && paquete != packageName) throw IOException("No es el Hub: $paquete")
            if (id != "hub" && paquete != "app.atomic$id") apuntes.edit().putString(id, paquete).apply()
            di("confirmar", total)
            Instalador.instalar(applicationContext, apk, paquete)
        } finally { instalando.set(false); pantallaEncendida(false) }
    }
    private fun pantallaEncendida(si: Boolean) = runOnUiThread { if (si) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }

    companion object {
        private const val TAG = "Atomic Hub"
        private const val ORIGEN = "https://atomichub.invalid"
    }
}
