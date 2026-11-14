package com.diid.stayflow.foundation

import android.app.Activity
import android.content.pm.PackageManager
import android.os.Build
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.facebook.react.uimanager.ViewManager
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.InstallStateUpdatedListener
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.InstallStatus
import com.google.android.play.core.install.model.UpdateAvailability

/**
 * Google Play owns eligibility and download. No silent restart, background timer or asset deletion.
 * [installed] tells JS the running versionCode (compared with the backend's published build) and whether Play installed
 * the app; only then can Play's in-app update apply, any other install opens the backend's store/test link.
 */
class AppUpdatesModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  private val manager = AppUpdateManagerFactory.create(context)
  private var observing = false
  private var lastInstallStatus: Int? = null
  private var lastPercent = -1
  private val listener = InstallStateUpdatedListener { state ->
    val events = context.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
    if (state.installStatus() == InstallStatus.DOWNLOADING && state.totalBytesToDownload() > 0) {
      val percent = (state.bytesDownloaded() * 100 / state.totalBytesToDownload()).toInt().coerceIn(0, 100)
      if (percent != lastPercent) {
        lastPercent = percent
        events.emit("StayFlowAppUpdateProgress", Arguments.createMap().apply { putDouble("fraction", percent / 100.0) })
      }
    } else lastPercent = -1
    if (lastInstallStatus == state.installStatus()) return@InstallStateUpdatedListener
    lastInstallStatus = state.installStatus()
    events.emit("StayFlowAppUpdateChanged", null)
  }
  override fun getName() = "StayFlowAppUpdates"
  @ReactMethod fun addListener(name: String) {
    if (!observing) { observing = true; manager.registerListener(listener) }
  }
  @ReactMethod fun removeListeners(count: Int) {
    if (observing) { observing = false; manager.unregisterListener(listener) }
  }
  override fun invalidate() {
    if (observing) manager.unregisterListener(listener)
    observing = false
    super.invalidate()
  }
  @ReactMethod fun installed(promise: Promise) {
    try {
      val packages = context.packageManager
      val name = context.packageName
      val info = if (Build.VERSION.SDK_INT >= 33) packages.getPackageInfo(name, PackageManager.PackageInfoFlags.of(0))
        else @Suppress("DEPRECATION") packages.getPackageInfo(name, 0)
      val build = if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else @Suppress("DEPRECATION") info.versionCode.toLong()
      val installer = if (Build.VERSION.SDK_INT >= 30) packages.getInstallSourceInfo(name).installingPackageName
        else @Suppress("DEPRECATION") packages.getInstallerPackageName(name)
      promise.resolve(Arguments.createMap().apply {
        putString("build", build.toString())
        putBoolean("playInstalled", installer == "com.android.vending")
      })
    } catch (error: Exception) {
      promise.reject("UPDATE_INSTALLED_UNKNOWN", "Unable to read the installed build")
    }
  }
  @ReactMethod fun check(promise: Promise) {
    manager.appUpdateInfo.addOnSuccessListener { info ->
      val action = when {
        info.installStatus() == InstallStatus.DOWNLOADED -> "restart"
        info.installStatus() == InstallStatus.DOWNLOADING || info.installStatus() == InstallStatus.PENDING -> "downloading"
        info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE && info.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE) -> "download"
        else -> "none"
      }
      promise.resolve(Arguments.createMap().apply {
        putString("action", action)
        putInt("build", info.availableVersionCode())
        if (action == "downloading" && info.totalBytesToDownload() > 0)
          putDouble("fraction", (info.bytesDownloaded().toDouble() / info.totalBytesToDownload()).coerceIn(0.0, 1.0))
      })
    }.addOnFailureListener { promise.reject("UPDATE_CHECK_FAILED", "Google Play update check unavailable") }
  }
  @ReactMethod fun apply(expectedBuild: Int, restart: Boolean, promise: Promise) {
    UiThreadUtil.runOnUiThread {
      val activity = context.currentActivity
      if (activity == null || activity.isFinishing) { promise.resolve("busy"); return@runOnUiThread }
      manager.appUpdateInfo.addOnSuccessListener { info ->
        if (info.availableVersionCode() != expectedBuild) { promise.resolve("cancelled"); return@addOnSuccessListener }
        if (restart) {
          if (info.installStatus() != InstallStatus.DOWNLOADED) { promise.resolve("cancelled"); return@addOnSuccessListener }
          manager.completeUpdate().addOnSuccessListener { promise.resolve("started") }
            .addOnFailureListener { promise.reject("UPDATE_INSTALL_FAILED", "Unable to complete update") }
        } else if (info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE && info.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE)) {
          manager.startUpdateFlow(info, activity, AppUpdateOptions.newBuilder(AppUpdateType.FLEXIBLE).setAllowAssetPackDeletion(false).build())
            .addOnSuccessListener { result -> promise.resolve(if (result == Activity.RESULT_OK) "started" else "cancelled") }
            .addOnFailureListener { promise.reject("UPDATE_START_FAILED", "Unable to start update") }
        } else promise.resolve("cancelled")
      }.addOnFailureListener { promise.reject("UPDATE_CHECK_FAILED", "Unable to check update") }
    }
  }
}
class AppUpdatesPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = listOf(AppUpdatesModule(context))
  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
