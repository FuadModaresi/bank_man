# Keep Capacitor plugin methods invoked via reflection
-keep class com.bankmanager.plugins.BankManagerPlugin { *; }
-keepclassmembers class * extends com.getcapacitor.Plugin {
    @com.getcapacitor.PluginMethod public void *(...);
}

# Keep WorkManager worker constructors
-keep class com.bankmanager.workers.SmsProcessingWorker { *; }

# SQLCipher native classes
-keep class net.zetetic.database.sqlcipher.** { *; }
