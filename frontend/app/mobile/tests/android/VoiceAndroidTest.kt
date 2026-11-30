package com.diid.stayflow

import android.app.Application
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.PowerManager
import android.os.SystemClock
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.ReadableMapKeySetIterator
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.ArgumentMatchers.any
import org.mockito.Mockito.doThrow
import org.mockito.Mockito.mock
import org.mockito.Mockito.mockingDetails
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowLooper
import org.robolectric.shadows.ShadowService
import org.robolectric.shadows.ShadowSystemClock
import java.time.Duration

/** Android framework contracts of the real Expo-generated native modules.
 * This suite does not exercise React Native screens or a physical device.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], application = Application::class)
class VoiceAndroidTest {
    private fun reactContext(): ReactApplicationContext {
        val app = RuntimeEnvironment.getApplication()
        return mock(ReactApplicationContext::class.java).also { context ->
            `when`(context.packageName).thenReturn(app.packageName)
            `when`(context.getSystemService(PowerManager::class.java))
                .thenReturn(app.getSystemService(PowerManager::class.java))
        }
    }

    @Before @After fun resetVoiceOwner() {
        VoiceListeningOwner.sessionKey = null
        VoiceListeningOwner.context = null
        VoiceListeningOwner.pendingStart = null
        VoiceListeningOwner.pendingForegroundStarts = 0
    }

    /** A React context whose service calls reach the real (shadowed) Android framework. */
    private fun serviceContext(): ReactApplicationContext {
        val app = RuntimeEnvironment.getApplication()
        shadowOf(app.getSystemService(PowerManager::class.java)).setIgnoringBatteryOptimizations(app.packageName, true)
        return reactContext().also { context ->
            `when`(context.startForegroundService(any(Intent::class.java)))
                .thenAnswer { app.startForegroundService(it.getArgument<Intent>(0)) }
            `when`(context.stopService(any(Intent::class.java)))
                .thenAnswer { app.stopService(it.getArgument<Intent>(0)) }
        }
    }

    /** The module hands every call to Android's main thread; this lets the queued ones run. */
    private fun idle() = ShadowLooper.idleMainLooper()

    private fun emptyCopy(): ReadableMap = mock(ReadableMap::class.java).also {
        `when`(it.keySetIterator()).thenReturn(mock(ReadableMapKeySetIterator::class.java))
    }

    private fun rejectionCodes(promise: Promise) =
        mockingDetails(promise).invocations.filter { it.method.name == "reject" }.map { it.arguments[0] }

    /** The service as Android runs it for the start the module requested; Android may refuse to promote it. */
    private fun startService(intent: Intent, refuseForeground: Boolean = false): ShadowService {
        val controller = Robolectric.buildService(VoiceListeningService::class.java, intent).create()
        val service = shadowOf(controller.get())
        if (refuseForeground) service.setThrowInStartForeground(IllegalStateException("foreground not allowed"))
        controller.startCommand(0, 1)
        return service
    }

    private fun leaveAction(key: String) = Intent(RuntimeEnvironment.getApplication(), VoiceListeningService::class.java)
        .setAction("com.diid.stayflow.voice.LEAVE").putExtra("sessionKey", key)

    @Test fun elapsedRealtimeUsesAndroidMonotonicClock() {
        val module = VoiceListeningModule(reactContext())
        val before = module.elapsedRealtime()
        ShadowSystemClock.advanceBy(Duration.ofSeconds(2))
        assertEquals(before + 2000.0, module.elapsedRealtime(), 0.0)
    }

    @Test fun batteryOptimizationStateIsForwardedToJavaScript() {
        val app = RuntimeEnvironment.getApplication()
        val power = app.getSystemService(PowerManager::class.java)
        val module = VoiceListeningModule(reactContext())
        val denied = mock(Promise::class.java)
        shadowOf(power).setIgnoringBatteryOptimizations(app.packageName, false)
        module.isBatteryOptimizationIgnored(denied)
        verify(denied).resolve(false)
        val allowed = mock(Promise::class.java)
        shadowOf(power).setIgnoringBatteryOptimizations(app.packageName, true)
        module.isBatteryOptimizationIgnored(allowed)
        verify(allowed).resolve(true)
    }

    @Test fun voiceServiceIsPrivateAndUsesMediaPlayback() {
        val app = RuntimeEnvironment.getApplication()
        val info = app.packageManager.getServiceInfo(
            ComponentName(app.packageName, app.packageName + ".VoiceListeningService"), 0)
        assertFalse(info.exported)
        assertEquals(ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK, info.foregroundServiceType)
    }

    @Test fun voicePermissionsArePresentInMergedManifest() {
        val app = RuntimeEnvironment.getApplication()
        val info = app.packageManager.getPackageInfo(app.packageName, PackageManager.GET_PERMISSIONS)
        val permissions = info.requestedPermissions.orEmpty().toSet()
        for (permission in listOf("FOREGROUND_SERVICE", "FOREGROUND_SERVICE_MEDIA_PLAYBACK",
                                  "POST_NOTIFICATIONS", "REQUEST_IGNORE_BATTERY_OPTIMIZATIONS")) {
            assertTrue(permission, permissions.contains("android.permission." + permission))
        }
    }

    @Test fun retryAfterIsBoundedByMonotonicLease() {
        val retry = VoiceHeartbeatRetry()
        val now = SystemClock.elapsedRealtime()
        assertEquals(3000L, retry.plan(now, now + 3000, "999999999999999999999"))
        ShadowSystemClock.advanceBy(Duration.ofSeconds(1))
        assertEquals(2000L, retry.remainingDelay(SystemClock.elapsedRealtime()))
        ShadowSystemClock.advanceBy(Duration.ofSeconds(3))
        assertEquals(0L, retry.remainingDelay(SystemClock.elapsedRealtime()))
    }

    @Test fun backoffGrowsAndResetStartsANewSession() {
        val retry = VoiceHeartbeatRetry()
        assertEquals(listOf(1000L, 2000L, 4000L, 8000L, 8000L),
            (1..5).map { retry.plan(100L, 100000L) })
        retry.reset()
        assertEquals(0L, retry.remainingDelay(100L))
        assertEquals(1000L, retry.plan(100L, 100000L, "invalid"))
        assertEquals(0L, retry.plan(100L, 99L))
    }

    @Test fun onlyTransientStatusesAreRetried() {
        for (status in listOf(408, 429, 500, 503, 599))
            assertTrue(status.toString(), VoiceHeartbeatRetry.isTransient(status))
        for (status in listOf(200, 400, 401, 403, 404, 600))
            assertFalse(status.toString(), VoiceHeartbeatRetry.isTransient(status))
    }

    @Test fun aStopBeforeTheServiceIsForegroundLeavesTheStopToTheService() {
        val app = RuntimeEnvironment.getApplication()
        val module = VoiceListeningModule(serviceContext())
        val started = mock(Promise::class.java)
        module.start("late", emptyCopy(), started)
        idle()
        assertEquals(1, VoiceListeningOwner.pendingForegroundStarts)
        val stopped = mock(Promise::class.java)
        module.stop("late", stopped)
        idle()
        // Android kills the app when a service started in the foreground is stopped before startForeground.
        assertNull(shadowOf(app).nextStoppedService)
        verify(stopped).resolve(null)
        assertEquals(listOf<Any?>("VOICE_FOREGROUND_CANCELLED"), rejectionCodes(started))

        val service = startService(shadowOf(app).nextStartedService)
        assertNotNull(service.lastForegroundNotification)
        assertTrue(service.isStoppedBySelf)
        assertEquals(0, VoiceListeningOwner.pendingForegroundStarts)
    }

    @Test fun aStopOfAServiceThatIsAlreadyForegroundStopsItAtOnce() {
        val app = RuntimeEnvironment.getApplication()
        VoiceListeningOwner.sessionKey = "running"
        VoiceListeningModule(serviceContext()).stop("running", mock(Promise::class.java))
        idle()
        assertNotNull(shadowOf(app).nextStoppedService)
    }

    @Test fun aReplacedSessionKeepsTheServiceAliveForTheStartThatOwnsIt() {
        val app = RuntimeEnvironment.getApplication()
        val module = VoiceListeningModule(serviceContext())
        module.start("old", emptyCopy(), mock(Promise::class.java))
        idle()
        module.start("new", emptyCopy(), mock(Promise::class.java))
        idle()
        assertEquals(2, VoiceListeningOwner.pendingForegroundStarts)

        val oldStart = shadowOf(app).nextStartedService
        val service = startService(oldStart)
        assertNotNull(service.lastForegroundNotification)
        assertFalse(service.isStoppedBySelf)
        assertEquals(1, VoiceListeningOwner.pendingForegroundStarts)
        assertEquals("new", VoiceListeningOwner.sessionKey)
    }

    @Test fun aStartAndroidRefusesLeavesNothingWaitingForTheForeground() {
        val context = serviceContext()
        doThrow(IllegalStateException("not allowed")).`when`(context).startForegroundService(any(Intent::class.java))
        val started = mock(Promise::class.java)
        VoiceListeningModule(context).start("refused", emptyCopy(), started)
        idle()
        assertEquals(0, VoiceListeningOwner.pendingForegroundStarts)
        assertNull(VoiceListeningOwner.sessionKey)
        assertEquals(listOf<Any?>("VOICE_FOREGROUND_START"), rejectionCodes(started))
    }

    @Test fun aSessionWhoseRuntimeCannotStartIsRejectedAfterTheServiceWentForeground() {
        val app = RuntimeEnvironment.getApplication()
        val started = mock(Promise::class.java)
        VoiceListeningOwner.sessionKey = "broken"
        VoiceListeningOwner.context = mock(ReactApplicationContext::class.java)
        VoiceListeningOwner.pendingStart = PendingStart("broken", started)
        VoiceListeningOwner.pendingForegroundStarts = 1

        val service = startService(Intent(app, VoiceListeningService::class.java).putExtra("sessionKey", "broken"))
        assertNotNull(service.lastForegroundNotification)
        assertTrue(service.isStoppedBySelf)
        assertEquals(listOf<Any?>("VOICE_FOREGROUND_START"), rejectionCodes(started))
        assertNull(VoiceListeningOwner.sessionKey)
    }

    @Test fun aServiceAndroidWillNotPromoteIsStoppedAndItsStartRejected() {
        val app = RuntimeEnvironment.getApplication()
        val module = VoiceListeningModule(serviceContext())
        val started = mock(Promise::class.java)
        module.start("refused", emptyCopy(), started)
        idle()

        // Even the bare notification is refused: nothing may escape onStartCommand, which would crash the app.
        val service = startService(shadowOf(app).nextStartedService, refuseForeground = true)
        assertNull(service.lastForegroundNotification)
        assertTrue(service.isStoppedBySelf)
        assertEquals(listOf<Any?>("VOICE_FOREGROUND_START"), rejectionCodes(started))
        assertNull(VoiceListeningOwner.sessionKey)
        assertNull(VoiceListeningOwner.pendingStart)
        assertEquals(0, VoiceListeningOwner.pendingForegroundStarts)
    }

    @Test fun aRefusedStartKeepsTheServiceForAStartThatIsStillOnItsWay() {
        val app = RuntimeEnvironment.getApplication()
        val module = VoiceListeningModule(serviceContext())
        module.start("first", emptyCopy(), mock(Promise::class.java))
        idle()
        module.start("second", emptyCopy(), mock(Promise::class.java))
        idle()
        val firstStart = shadowOf(app).nextStartedService

        val service = startService(firstStart, refuseForeground = true)
        assertFalse(service.isStoppedBySelf)
        assertEquals(1, VoiceListeningOwner.pendingForegroundStarts)
    }

    @Test fun aStartOfAReplacedSessionNeverRejectsTheSessionThatReplacedIt() {
        val app = RuntimeEnvironment.getApplication()
        val module = VoiceListeningModule(serviceContext())
        val old = mock(Promise::class.java)
        val current = mock(Promise::class.java)
        module.start("old", emptyCopy(), old)
        idle()
        val oldStart = shadowOf(app).nextStartedService
        module.start("new", emptyCopy(), current)
        idle()
        assertEquals(listOf<Any?>("VOICE_FOREGROUND_SUPERSEDED"), rejectionCodes(old))

        startService(oldStart, refuseForeground = true)
        assertEquals(emptyList<Any?>(), rejectionCodes(current))
        assertEquals("new", VoiceListeningOwner.sessionKey)
        assertEquals("new", VoiceListeningOwner.pendingStart?.key)
    }

    @Test fun aLeaveActionForAnotherSessionNeverStopsAServiceWhileAStartIsOnItsWay() {
        val module = VoiceListeningModule(serviceContext())
        module.start("coming", emptyCopy(), mock(Promise::class.java))
        idle()
        assertEquals(1, VoiceListeningOwner.pendingForegroundStarts)

        // Stopping before that start went foreground would crash the app: the stop is left to the start itself.
        assertFalse(startService(leaveAction("gone")).isStoppedBySelf)
        assertEquals("coming", VoiceListeningOwner.sessionKey)
        assertEquals(1, VoiceListeningOwner.pendingForegroundStarts)
    }

    @Test fun aLeaveActionForASessionWithoutAReactInstanceStopsOnlyWhenNothingIsOnItsWay() {
        VoiceListeningOwner.context = mock(ReactApplicationContext::class.java)

        VoiceListeningOwner.sessionKey = "mine"
        VoiceListeningOwner.pendingForegroundStarts = 1
        assertFalse(startService(leaveAction("mine")).isStoppedBySelf)
        assertNull(VoiceListeningOwner.sessionKey)

        VoiceListeningOwner.sessionKey = "mine"
        VoiceListeningOwner.pendingForegroundStarts = 0
        assertTrue(startService(leaveAction("mine")).isStoppedBySelf)
    }

    @Test fun aLeaveActionWithNoSessionStopsAServiceNothingElseIsStarting() {
        assertTrue(startService(leaveAction("gone")).isStoppedBySelf)
    }
}
