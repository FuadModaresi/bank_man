package com.bankmanager.app

import android.os.Bundle
import com.bankmanager.plugins.BankManagerPlugin
import com.getcapacitor.BridgeActivity

/**
 * Capacitor BridgeActivity entry point registering `BankManagerPlugin`.
 *
 * NOTE: Not yet compiled or tested on a physical Android device (Android SDK unavailable in sandbox).
 */
class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(BankManagerPlugin::class.java)
        super.onCreate(savedInstanceState)
    }
}
