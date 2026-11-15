package com.diid.stayflow.foundation

import android.content.Context
import android.net.ConnectivityManager
import android.net.LinkProperties
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.util.Log
import org.webrtc.NetworkChangeDetector
import org.webrtc.NetworkChangeDetector.ConnectionType
import org.webrtc.NetworkChangeDetector.IPAddress
import org.webrtc.NetworkChangeDetector.NetworkInformation
import org.webrtc.NetworkMonitor
import org.webrtc.NetworkMonitorAutoDetect

/** Include local VPNs (such as Tailscale) that do not advertise INTERNET. */
internal class VpnNetworkMonitor(
  private val observer: NetworkChangeDetector.Observer,
  context: Context,
) : NetworkChangeDetector {
  private val connectivity = context.getSystemService(ConnectivityManager::class.java)
  private val delegate = NetworkMonitorAutoDetect(observer, context)
  private val vpnNetworks = mutableMapOf<Network, NetworkInformation>()
  private var destroyed = false
  private val callback = object : ConnectivityManager.NetworkCallback() {
    override fun onAvailable(network: Network) = update(network)
    override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) = update(network)
    override fun onLinkPropertiesChanged(network: Network, properties: LinkProperties) = update(network)
    override fun onLost(network: Network) = remove(network)
  }

  init {
    // clearCapabilities removes NOT_VPN; INTERNET is deliberately not required.
    connectivity.registerNetworkCallback(
      NetworkRequest.Builder().clearCapabilities()
        .addTransportType(NetworkCapabilities.TRANSPORT_VPN).build(),
      callback,
    )
    connectivity.allNetworks.forEach { update(it) }
  }

  private fun information(network: Network): NetworkInformation? {
    val capabilities = connectivity.getNetworkCapabilities(network) ?: return null
    if (!capabilities.hasTransport(NetworkCapabilities.TRANSPORT_VPN) ||
      capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)) return null
    val properties = connectivity.getLinkProperties(network) ?: return null
    val name = properties.interfaceName ?: return null
    val addresses = properties.linkAddresses.map { IPAddress(it.address.address) }.toTypedArray()
    if (addresses.isEmpty()) return null
    return NetworkInformation(name, ConnectionType.CONNECTION_VPN,
      ConnectionType.CONNECTION_UNKNOWN, network.networkHandle, addresses)
  }

  @Synchronized
  private fun update(network: Network) {
    if (destroyed) return
    val info = information(network)
    if (info == null) {
      val previous = vpnNetworks.remove(network)
      // INTERNET VPNs are owned by the standard detector; preserve that handoff.
      val handledByDelegate = connectivity.getNetworkCapabilities(network)
        ?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
      if (previous != null && !handledByDelegate) {
        observer.onNetworkDisconnect(previous.handle)
      }
      return
    }
    val previous = vpnNetworks.put(network, info)
    if (previous != null && previous.name == info.name &&
      previous.ipAddresses.map { it.address.toList() } == info.ipAddresses.map { it.address.toList() }) return
    Log.i("VpnNetworkMonitor", "Registering local VPN interface ${info.name} with WebRTC")
    observer.onNetworkConnect(info)
  }

  @Synchronized
  private fun remove(network: Network) {
    if (destroyed) return
    vpnNetworks.remove(network)?.let { observer.onNetworkDisconnect(it.handle) }
  }

  override fun getCurrentConnectionType(): ConnectionType = delegate.currentConnectionType
  override fun supportNetworkCallback(): Boolean = delegate.supportNetworkCallback()

  @Synchronized
  override fun getActiveNetworkList(): List<NetworkInformation> =
    ((delegate.activeNetworkList ?: emptyList()) + vpnNetworks.values).distinctBy { it.handle }

  @Synchronized
  override fun destroy() {
    if (destroyed) return
    destroyed = true
    connectivity.unregisterNetworkCallback(callback)
    vpnNetworks.clear()
    delegate.destroy()
  }

  companion object {
    fun install() {
      NetworkMonitor.getInstance().setNetworkChangeDetectorFactory { observer, context ->
        VpnNetworkMonitor(observer, context)
      }
    }
  }
}
