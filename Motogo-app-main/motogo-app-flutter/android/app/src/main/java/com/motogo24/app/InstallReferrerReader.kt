package com.motogo24.app

import android.content.Context
import android.os.Handler
import android.os.Looper
import com.android.installreferrer.api.InstallReferrerClient
import com.android.installreferrer.api.InstallReferrerStateListener
import io.flutter.plugin.common.MethodChannel

/**
 * Z jaké kampaně byla appka nainstalována (Google Play Install Referrer) — Dart: InstallSource.
 * Vrací řetězec z Google Play (i prázdný), nebo null, když se Google Play nepodařilo zeptat.
 * Dart se ptá jen se souhlasem uživatele s marketingem a jen jednou.
 */
object InstallReferrerReader {
    fun read(context: Context, result: MethodChannel.Result) {
        val main = Handler(Looper.getMainLooper())
        val client: InstallReferrerClient? = try {
            InstallReferrerClient.newBuilder(context.applicationContext).build()
        } catch (e: Throwable) {
            null
        }
        if (client == null) {
            result.success(null)
            return
        }
        var answered = false
        val finish: (String?) -> Unit = { value ->
            main.post {
                if (!answered) {
                    answered = true
                    try {
                        client.endConnection()
                    } catch (e: Throwable) {
                        // už odpojeno
                    }
                    result.success(value)
                }
            }
        }
        try {
            client.startConnection(object : InstallReferrerStateListener {
                override fun onInstallReferrerSetupFinished(responseCode: Int) {
                    var value: String? = null
                    if (responseCode == InstallReferrerClient.InstallReferrerResponse.OK) {
                        try {
                            value = client.installReferrer.installReferrer ?: ""
                        } catch (e: Throwable) {
                            value = null
                        }
                    }
                    finish(value)
                }

                override fun onInstallReferrerServiceDisconnected() {
                    finish(null)
                }
            })
        } catch (e: Throwable) {
            finish(null)
        }
    }
}
