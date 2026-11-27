package com.apexclimb.game;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.res.AssetManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Matrix;
import android.media.ExifInterface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothServerSocket;
import android.bluetooth.BluetoothSocket;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.IntentFilter;
import android.net.wifi.WifiManager;
import org.json.JSONArray;
import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

public class MainActivity extends Activity {
    private static final String APP_HOST = "appassets.androidplatform.net";
    private static final int REQ_CAMERA_PERMISSION = 1001;
    private static final int REQ_TAKE_PHOTO = 1002;
    private static final int REQ_PICK_GALLERY = 1003;
    private static final int REQ_FILE_CHOOSER = 1004;
    private static final int REQ_BT_PERMISSIONS = 1005;
    private static final int REQ_BT_ENABLE = 1006;
    private static final int REQ_BT_DISCOVERABLE = 1007;
    private static final String KEY_PENDING_PHOTO_PATH = "pending_photo_path";

    private WebView webView;
    private String pendingCameraFilePath;
    private ValueCallback<Uri[]> fileChooserCallback;
    private AndroidWifiBridge wifiBridge;
    private AndroidBluetoothBridge bluetoothBridge;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        if (savedInstanceState != null) {
            pendingCameraFilePath = savedInstanceState.getString(KEY_PENDING_PHOTO_PATH);
        }

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#020617"));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setVerticalScrollBarEnabled(false);
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);

        wifiBridge = new AndroidWifiBridge();
        bluetoothBridge = new AndroidBluetoothBridge();
        webView.addJavascriptInterface(new AndroidDriverBridge(), "AndroidDriverBridge");
        webView.addJavascriptInterface(wifiBridge, "AndroidWifiBridge");
        webView.addJavascriptInterface(bluetoothBridge, "AndroidBluetoothBridge");
        webView.setWebViewClient(new LocalAssetWebViewClient(getAssets()));
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(
                WebView view,
                ValueCallback<Uri[]> filePathCallback,
                FileChooserParams fileChooserParams
            ) {
                if (fileChooserCallback != null) {
                    fileChooserCallback.onReceiveValue(null);
                }
                fileChooserCallback = filePathCallback;
                Intent intent = fileChooserParams != null
                    ? fileChooserParams.createIntent()
                    : new Intent(Intent.ACTION_GET_CONTENT).setType("image/*");
                try {
                    startActivityForResult(intent, REQ_FILE_CHOOSER);
                } catch (Exception e) {
                    fileChooserCallback = null;
                    return false;
                }
                return true;
            }
        });

        setContentView(webView);
        applyImmersiveMode();

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl("https://" + APP_HOST + "/index.html");
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (pendingCameraFilePath != null) {
            outState.putString(KEY_PENDING_PHOTO_PATH, pendingCameraFilePath);
        }
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        applyImmersiveMode();
        if (webView != null) {
            webView.onResume();
            webView.resumeTimers();
        }
    }

    @Override
    protected void onPause() {
        if (webView != null) {
            webView.onPause();
            webView.pauseTimers();
        }
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (wifiBridge != null) {
            wifiBridge.stopAll();
        }
        if (bluetoothBridge != null) {
            bluetoothBridge.stopAll();
        }
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyImmersiveMode();
        }
    }

    private void applyImmersiveMode() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                controller.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                controller.setSystemBarsBehavior(
                    WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                );
            }
        } else {
            View decor = getWindow().getDecorView();
            decor.setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_FULLSCREEN
            );
        }
    }

    private void launchCameraIntent() {
        Intent cameraIntent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
        if (cameraIntent.resolveActivity(getPackageManager()) == null) {
            notifyJsError("No camera app available on this device.");
            return;
        }

        File dir = new File(getCacheDir(), "driver_capture");
        if (!dir.exists()) {
            dir.mkdirs();
        }
        File photoFile = new File(dir, "driver_cam_" + System.currentTimeMillis() + ".jpg");
        pendingCameraFilePath = photoFile.getAbsolutePath();

        Uri photoUri = Uri.parse(
            "content://" + PhotoContentProvider.AUTHORITY + "/capture/" + photoFile.getName()
        );
        cameraIntent.putExtra(MediaStore.EXTRA_OUTPUT, photoUri);
        cameraIntent.setClipData(ClipData.newRawUri("driver_photo", photoUri));
        cameraIntent.addFlags(
            Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION
        );

        List<ResolveInfo> resInfos = getPackageManager().queryIntentActivities(
            cameraIntent,
            PackageManager.MATCH_DEFAULT_ONLY
        );
        for (ResolveInfo info : resInfos) {
            grantUriPermission(
                info.activityInfo.packageName,
                photoUri,
                Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION
            );
        }

        try {
            startActivityForResult(cameraIntent, REQ_TAKE_PHOTO);
        } catch (Exception e) {
            notifyJsError("Unable to open camera.");
        }
    }

    private void launchGalleryIntent() {
        Intent pickIntent = new Intent(Intent.ACTION_GET_CONTENT);
        pickIntent.setType("image/*");
        pickIntent.addCategory(Intent.CATEGORY_OPENABLE);
        try {
            startActivityForResult(Intent.createChooser(pickIntent, "Select Driver Photo"), REQ_PICK_GALLERY);
        } catch (Exception e) {
            notifyJsError("Unable to open gallery.");
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_CAMERA_PERMISSION) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                launchCameraIntent();
            } else {
                notifyJsError("Camera permission was denied.");
            }
            return;
        }
        if (requestCode == REQ_BT_PERMISSIONS) {
            boolean allGranted = grantResults.length > 0;
            for (int res : grantResults) {
                if (res != PackageManager.PERMISSION_GRANTED) {
                    allGranted = false;
                    break;
                }
            }
            emitBtEvent("permissions_result", allGranted ? "granted" : "denied");
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);

        if (requestCode == REQ_BT_ENABLE) {
            emitBtEvent("bt_enabled", resultCode == RESULT_OK ? "true" : "false");
            return;
        }

        if (requestCode == REQ_BT_DISCOVERABLE) {
            emitBtEvent("discoverable", resultCode > 0 ? "true" : "false");
            return;
        }

        if (requestCode == REQ_FILE_CHOOSER) {
            if (fileChooserCallback != null) {
                Uri[] results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
                fileChooserCallback.onReceiveValue(results);
                fileChooserCallback = null;
            }
            return;
        }

        if (requestCode == REQ_TAKE_PHOTO) {
            if (resultCode == RESULT_OK) {
                if (pendingCameraFilePath != null) {
                    File f = new File(pendingCameraFilePath);
                    if (f.exists() && f.length() > 0) {
                        processUriInBackground(Uri.fromFile(f));
                        return;
                    }
                }
                if (data != null && data.getData() != null) {
                    processUriInBackground(data.getData());
                    return;
                }
                notifyJsError("Captured photo could not be saved.");
            } else {
                notifyJsError("cancelled");
            }
            return;
        }

        if (requestCode == REQ_PICK_GALLERY) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                processUriInBackground(data.getData());
            } else {
                notifyJsError("cancelled");
            }
        }
    }

    private void processUriInBackground(final Uri uri) {
        new Thread(() -> {
            try {
                final String dataUrl = decodeAndNormalizePhoto(uri);
                if (dataUrl != null) {
                    runOnUiThread(() -> notifyJsSuccess(dataUrl));
                } else {
                    runOnUiThread(() -> notifyJsError("Could not decode the selected photo."));
                }
            } catch (Exception e) {
                runOnUiThread(() -> notifyJsError("Failed to process photo."));
            }
        }).start();
    }

    private String decodeAndNormalizePhoto(Uri uri) throws IOException {
        BitmapFactory.Options boundsOpts = new BitmapFactory.Options();
        boundsOpts.inJustDecodeBounds = true;
        try (InputStream is = openUriStream(uri)) {
            if (is == null) return null;
            BitmapFactory.decodeStream(is, null, boundsOpts);
        }

        if (boundsOpts.outWidth <= 0 || boundsOpts.outHeight <= 0) {
            return null;
        }

        int sampleSize = 1;
        while ((boundsOpts.outWidth / sampleSize) > 1024 || (boundsOpts.outHeight / sampleSize) > 1024) {
            sampleSize *= 2;
        }

        BitmapFactory.Options decodeOpts = new BitmapFactory.Options();
        decodeOpts.inSampleSize = sampleSize;
        Bitmap decoded;
        try (InputStream is = openUriStream(uri)) {
            if (is == null) return null;
            decoded = BitmapFactory.decodeStream(is, null, decodeOpts);
        }
        if (decoded == null) return null;

        int orientation = ExifInterface.ORIENTATION_NORMAL;
        try (InputStream exifStream = openUriStream(uri)) {
            if (exifStream != null) {
                ExifInterface exif = new ExifInterface(exifStream);
                orientation = exif.getAttributeInt(
                    ExifInterface.TAG_ORIENTATION,
                    ExifInterface.ORIENTATION_NORMAL
                );
            }
        } catch (Exception ignored) {
        }

        Matrix matrix = new Matrix();
        switch (orientation) {
            case ExifInterface.ORIENTATION_ROTATE_90:
                matrix.postRotate(90);
                break;
            case ExifInterface.ORIENTATION_ROTATE_180:
                matrix.postRotate(180);
                break;
            case ExifInterface.ORIENTATION_ROTATE_270:
                matrix.postRotate(270);
                break;
            case ExifInterface.ORIENTATION_FLIP_HORIZONTAL:
                matrix.postScale(-1, 1);
                break;
            case ExifInterface.ORIENTATION_FLIP_VERTICAL:
                matrix.postScale(1, -1);
                break;
            case ExifInterface.ORIENTATION_TRANSPOSE:
                matrix.postRotate(90);
                matrix.postScale(-1, 1);
                break;
            case ExifInterface.ORIENTATION_TRANSVERSE:
                matrix.postRotate(270);
                matrix.postScale(-1, 1);
                break;
            default:
                break;
        }

        // Preserve exact 1:1 proportions while keeping max dimension <= 512px
        int w = decoded.getWidth();
        int h = decoded.getHeight();
        int maxDim = Math.max(w, h);
        if (maxDim > 512) {
            float scale = 512f / maxDim;
            matrix.postScale(scale, scale);
        }

        Bitmap normalized = Bitmap.createBitmap(decoded, 0, 0, w, h, matrix, true);
        if (normalized != decoded) {
            decoded.recycle();
        }

        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        normalized.compress(Bitmap.CompressFormat.JPEG, 90, baos);
        normalized.recycle();

        String b64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
        return "data:image/jpeg;base64," + b64;
    }

    private InputStream openUriStream(Uri uri) throws IOException {
        if ("file".equals(uri.getScheme()) && uri.getPath() != null) {
            return new java.io.FileInputStream(uri.getPath());
        }
        return getContentResolver().openInputStream(uri);
    }

    private void notifyJsSuccess(String dataUrl) {
        if (webView == null) return;
        String quoted = JSONObject.quote(dataUrl);
        webView.evaluateJavascript(
            "window.__onNativeDriverPhotoSelected && window.__onNativeDriverPhotoSelected(" + quoted + ");",
            null
        );
    }

    private void notifyJsError(String msg) {
        if (webView == null) return;
        String quoted = JSONObject.quote(msg);
        webView.evaluateJavascript(
            "window.__onNativeDriverPhotoError && window.__onNativeDriverPhotoError(" + quoted + ");",
            null
        );
    }

    private class AndroidDriverBridge {
        @JavascriptInterface
        public boolean isNativeAvailable() {
            return true;
        }

        @JavascriptInterface
        public void takePhoto() {
            runOnUiThread(() -> {
                if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAMERA_PERMISSION);
                } else {
                    launchCameraIntent();
                }
            });
        }

        @JavascriptInterface
        public void pickFromGallery() {
            runOnUiThread(MainActivity.this::launchGalleryIntent);
        }
    }

    private void emitWifiEvent(final String eventName, final String payloadJson) {
        runOnUiThread(() -> {
            if (webView == null) return;
            String ev = JSONObject.quote(eventName);
            String pl = JSONObject.quote(payloadJson == null ? "" : payloadJson);
            webView.evaluateJavascript(
                "window.__onNativeWifiEvent && window.__onNativeWifiEvent(" + ev + "," + pl + ");",
                null
            );
        });
    }

    private void emitWifiMessage(final String messageJson) {
        runOnUiThread(() -> {
            if (webView == null) return;
            String quoted = JSONObject.quote(messageJson);
            webView.evaluateJavascript(
                "window.__onNativeWifiMessage && window.__onNativeWifiMessage(" + quoted + ");",
                null
            );
        });
    }

    private void emitWifiHostFound(final String hostJson) {
        runOnUiThread(() -> {
            if (webView == null) return;
            String quoted = JSONObject.quote(hostJson);
            webView.evaluateJavascript(
                "window.__onNativeWifiHostFound && window.__onNativeWifiHostFound(" + quoted + ");",
                null
            );
        });
    }

    private class AndroidWifiBridge {
        private static final int DEFAULT_TCP_PORT = 19842;
        private static final int DISCOVERY_UDP_PORT = 19843;

        private volatile boolean active = false;
        private volatile boolean discovering = false;
        private ServerSocket serverSocket;
        private Socket peerSocket;
        private DatagramSocket discoveryListenSocket;
        private WifiManager.MulticastLock multicastLock;
        private final LinkedBlockingQueue<String> sendQueue = new LinkedBlockingQueue<>(128);

        @JavascriptInterface
        public boolean isNativeAvailable() {
            return true;
        }

        @JavascriptInterface
        public String getLocalIpAddress() {
            try {
                List<NetworkInterface> interfaces = Collections.list(NetworkInterface.getNetworkInterfaces());
                String fallbackIp = "";
                for (NetworkInterface nif : interfaces) {
                    if (!nif.isUp() || nif.isLoopback()) continue;
                    String name = nif.getName().toLowerCase();
                    Enumeration<InetAddress> addrs = nif.getInetAddresses();
                    while (addrs.hasMoreElements()) {
                        InetAddress addr = addrs.nextElement();
                        if (addr instanceof Inet4Address && !addr.isLoopbackAddress()) {
                            String ip = addr.getHostAddress();
                            if (ip == null) continue;
                            if (name.startsWith("wlan") || name.startsWith("ap") || name.startsWith("wifi")) {
                                return ip;
                            }
                            if (addr.isSiteLocalAddress() && fallbackIp.isEmpty()) {
                                fallbackIp = ip;
                            }
                        }
                    }
                }
                return fallbackIp;
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public int startHost(final String hostName, final String trackId, final String vehicleId) {
            stopAll();
            active = true;

            int boundPort = DEFAULT_TCP_PORT;
            try {
                try {
                    serverSocket = new ServerSocket(DEFAULT_TCP_PORT);
                } catch (IOException busy) {
                    serverSocket = new ServerSocket(0);
                }
                boundPort = serverSocket.getLocalPort();
            } catch (IOException e) {
                emitWifiEvent("error", "Could not open Wi-Fi host socket.");
                return -1;
            }

            final int tcpPort = boundPort;
            final String localIp = getLocalIpAddress();

            // Accept incoming Guest TCP connection
            new Thread(() -> {
                try {
                    ServerSocket ss = serverSocket;
                    if (ss == null) return;
                    Socket client = ss.accept();
                    if (!active) {
                        client.close();
                        return;
                    }
                    configureLowLatencySocket(client);
                    peerSocket = client;
                    emitWifiEvent("peer_connected", client.getInetAddress().getHostAddress());
                    startSocketLoops(client);
                } catch (Exception e) {
                    if (active) {
                        emitWifiEvent("error", "Host accept stopped.");
                    }
                }
            }, "ApexWifiAccept").start();

            // Broadcast UDP discovery beacon until Guest connects or Host closes
            new Thread(() -> {
                DatagramSocket udp = null;
                try {
                    udp = new DatagramSocket();
                    udp.setBroadcast(true);
                    while (active && peerSocket == null) {
                        try {
                            JSONObject beacon = new JSONObject();
                            beacon.put("magic", "APEX_CLIMB_WIFI_V1");
                            beacon.put("hostName", hostName == null ? "Host Driver" : hostName);
                            beacon.put("trackId", trackId == null ? "countryside" : trackId);
                            beacon.put("vehicleId", vehicleId == null ? "jeep" : vehicleId);
                            beacon.put("ip", getLocalIpAddress());
                            beacon.put("port", tcpPort);
                            byte[] data = beacon.toString().getBytes(StandardCharsets.UTF_8);

                            sendBroadcastPacket(udp, data, "255.255.255.255", DISCOVERY_UDP_PORT);
                            // Also send to each interface's directed broadcast address for Android hotspots
                            List<NetworkInterface> nifs = Collections.list(NetworkInterface.getNetworkInterfaces());
                            for (NetworkInterface nif : nifs) {
                                if (!nif.isUp() || nif.isLoopback()) continue;
                                for (InterfaceAddress ia : nif.getInterfaceAddresses()) {
                                    InetAddress bcast = ia.getBroadcast();
                                    if (bcast != null) {
                                        sendBroadcastPacket(udp, data, bcast.getHostAddress(), DISCOVERY_UDP_PORT);
                                    }
                                }
                            }
                        } catch (Exception ignored) {
                        }
                        Thread.sleep(500);
                    }
                } catch (Exception ignored) {
                } finally {
                    if (udp != null) {
                        try { udp.close(); } catch (Exception ignored) {}
                    }
                }
            }, "ApexWifiBeacon").start();

            emitWifiEvent("hosted", localIp + ":" + tcpPort);
            return tcpPort;
        }

        private void sendBroadcastPacket(DatagramSocket udp, byte[] data, String addr, int port) {
            try {
                InetAddress target = InetAddress.getByName(addr);
                DatagramPacket packet = new DatagramPacket(data, data.length, target, port);
                udp.send(packet);
            } catch (Exception ignored) {
            }
        }

        @JavascriptInterface
        public void startDiscovery() {
            stopDiscovery();
            discovering = true;

            try {
                WifiManager wm = (WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE);
                if (wm != null) {
                    multicastLock = wm.createMulticastLock("ApexClimbDiscovery");
                    multicastLock.setReferenceCounted(false);
                    multicastLock.acquire();
                }
            } catch (Exception ignored) {
            }

            new Thread(() -> {
                try {
                    discoveryListenSocket = new DatagramSocket(null);
                    discoveryListenSocket.setReuseAddress(true);
                    discoveryListenSocket.setBroadcast(true);
                    discoveryListenSocket.bind(new InetSocketAddress(DISCOVERY_UDP_PORT));
                    discoveryListenSocket.setSoTimeout(1000);
                    byte[] buf = new byte[2048];
                    String myIp = getLocalIpAddress();

                    while (discovering) {
                        try {
                            DatagramPacket pkt = new DatagramPacket(buf, buf.length);
                            discoveryListenSocket.receive(pkt);
                            String raw = new String(pkt.getData(), 0, pkt.getLength(), StandardCharsets.UTF_8);
                            JSONObject obj = new JSONObject(raw);
                            if ("APEX_CLIMB_WIFI_V1".equals(obj.optString("magic"))) {
                                String senderIp = pkt.getAddress().getHostAddress();
                                String advertisedIp = obj.optString("ip", "");
                                String useIp = (advertisedIp != null && !advertisedIp.isEmpty()) ? advertisedIp : senderIp;
                                if (!useIp.equals(myIp)) {
                                    obj.put("ip", useIp);
                                    emitWifiHostFound(obj.toString());
                                }
                            }
                        } catch (java.net.SocketTimeoutException ignored) {
                        } catch (Exception ignored) {
                        }
                    }
                } catch (Exception ignored) {
                }
            }, "ApexWifiDiscover").start();
        }

        @JavascriptInterface
        public void stopDiscovery() {
            discovering = false;
            if (discoveryListenSocket != null) {
                try { discoveryListenSocket.close(); } catch (Exception ignored) {}
                discoveryListenSocket = null;
            }
            if (multicastLock != null) {
                try {
                    if (multicastLock.isHeld()) multicastLock.release();
                } catch (Exception ignored) {}
                multicastLock = null;
            }
        }

        @JavascriptInterface
        public void connectToHost(final String ip, final int port) {
            stopAll();
            active = true;
            final int targetPort = port > 0 ? port : DEFAULT_TCP_PORT;

            new Thread(() -> {
                try {
                    Socket sock = new Socket();
                    sock.connect(new InetSocketAddress(ip.trim(), targetPort), 4500);
                    if (!active) {
                        sock.close();
                        return;
                    }
                    configureLowLatencySocket(sock);
                    peerSocket = sock;
                    emitWifiEvent("connected", ip.trim());
                    startSocketLoops(sock);
                } catch (Exception e) {
                    if (active) {
                        emitWifiEvent("error", "Could not connect to " + ip + ":" + targetPort);
                    }
                }
            }, "ApexWifiConnect").start();
        }

        private void configureLowLatencySocket(Socket sock) {
            try {
                sock.setTcpNoDelay(true);
                sock.setKeepAlive(true);
                sock.setTrafficClass(0x10); // IPTOS_LOWDELAY
            } catch (Exception ignored) {
            }
        }

        private void startSocketLoops(final Socket sock) {
            sendQueue.clear();

            // Writer thread (single-writer queue prevents WebView UI blocking)
            new Thread(() -> {
                try {
                    BufferedWriter writer = new BufferedWriter(
                        new OutputStreamWriter(sock.getOutputStream(), StandardCharsets.UTF_8)
                    );
                    while (active && !sock.isClosed()) {
                        String line = sendQueue.poll(250, TimeUnit.MILLISECONDS);
                        if (line != null) {
                            writer.write(line);
                            writer.write('\n');
                            // Drain any queued messages in a single flush for minimal syscall overhead
                            while ((line = sendQueue.poll()) != null) {
                                writer.write(line);
                                writer.write('\n');
                            }
                            writer.flush();
                        }
                    }
                } catch (Exception ignored) {
                }
            }, "ApexWifiWriter").start();

            // Reader thread
            new Thread(() -> {
                try {
                    BufferedReader reader = new BufferedReader(
                        new InputStreamReader(sock.getInputStream(), StandardCharsets.UTF_8)
                    );
                    String line;
                    while (active && (line = reader.readLine()) != null) {
                        if (!line.isEmpty()) {
                            emitWifiMessage(line);
                        }
                    }
                } catch (Exception ignored) {
                } finally {
                    if (active) {
                        active = false;
                        emitWifiEvent("disconnected", "Peer disconnected.");
                    }
                }
            }, "ApexWifiReader").start();
        }

        @JavascriptInterface
        public void sendMessage(final String json) {
            if (!active || peerSocket == null || json == null) return;
            // Drop oldest state frame if queue backs up so latency never builds
            if (!sendQueue.offer(json)) {
                sendQueue.poll();
                sendQueue.offer(json);
            }
        }

        @JavascriptInterface
        public void stopAll() {
            active = false;
            stopDiscovery();
            sendQueue.clear();
            if (peerSocket != null) {
                try { peerSocket.close(); } catch (Exception ignored) {}
                peerSocket = null;
            }
            if (serverSocket != null) {
                try { serverSocket.close(); } catch (Exception ignored) {}
                serverSocket = null;
            }
        }
    }

    private void emitBtEvent(final String eventName, final String payloadJson) {
        runOnUiThread(() -> {
            if (webView == null) return;
            String ev = JSONObject.quote(eventName);
            String pl = JSONObject.quote(payloadJson == null ? "" : payloadJson);
            webView.evaluateJavascript(
                "window.__onNativeBtEvent && window.__onNativeBtEvent(" + ev + "," + pl + ");",
                null
            );
        });
    }

    private void emitBtMessage(final String messageJson) {
        runOnUiThread(() -> {
            if (webView == null) return;
            String quoted = JSONObject.quote(messageJson);
            webView.evaluateJavascript(
                "window.__onNativeBtMessage && window.__onNativeBtMessage(" + quoted + ");",
                null
            );
        });
    }

    private void emitBtDeviceFound(final String deviceJson) {
        runOnUiThread(() -> {
            if (webView == null) return;
            String quoted = JSONObject.quote(deviceJson);
            webView.evaluateJavascript(
                "window.__onNativeBtDeviceFound && window.__onNativeBtDeviceFound(" + quoted + ");",
                null
            );
        });
    }

    private void emitBtPairState(final String address, final String state) {
        runOnUiThread(() -> {
            if (webView == null) return;
            String addrQ = JSONObject.quote(address == null ? "" : address);
            String stateQ = JSONObject.quote(state == null ? "" : state);
            webView.evaluateJavascript(
                "window.__onNativeBtPairState && window.__onNativeBtPairState(" + addrQ + "," + stateQ + ");",
                null
            );
        });
    }

    private class AndroidBluetoothBridge {
        private final UUID APEX_BT_UUID = UUID.fromString("8a4f2c10-6b3e-4d91-9f2a-3c7e8b104219");
        private static final String SERVICE_NAME = "ApexClimbBT";

        private volatile boolean active = false;
        private volatile boolean receiverRegistered = false;
        private BluetoothServerSocket btServerSocket;
        private BluetoothSocket btSocket;
        private final LinkedBlockingQueue<String> sendQueue = new LinkedBlockingQueue<>(128);

        private final BroadcastReceiver btReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                String action = intent.getAction();
                if (BluetoothDevice.ACTION_FOUND.equals(action)) {
                    BluetoothDevice device = intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE);
                    if (device == null) return;
                    try {
                        String addr = device.getAddress();
                        if (addr == null || addr.isEmpty()) return;
                        String name = device.getName();
                        boolean bonded = device.getBondState() == BluetoothDevice.BOND_BONDED;
                        short rssi = intent.getShortExtra(BluetoothDevice.EXTRA_RSSI, Short.MIN_VALUE);

                        JSONObject obj = new JSONObject();
                        obj.put("name", (name != null && !name.isEmpty()) ? name : "Bluetooth Device (" + addr + ")");
                        obj.put("address", addr);
                        obj.put("bonded", bonded);
                        if (rssi != Short.MIN_VALUE) {
                            obj.put("rssi", (int) rssi);
                        }
                        emitBtDeviceFound(obj.toString());
                    } catch (SecurityException ignored) {
                    } catch (Exception ignored) {
                    }
                } else if (BluetoothAdapter.ACTION_DISCOVERY_FINISHED.equals(action)) {
                    emitBtEvent("discovery_finished", "");
                } else if (BluetoothDevice.ACTION_BOND_STATE_CHANGED.equals(action)) {
                    BluetoothDevice device = intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE);
                    if (device == null) return;
                    int bondState = intent.getIntExtra(BluetoothDevice.EXTRA_BOND_STATE, BluetoothDevice.BOND_NONE);
                    String stateStr = bondState == BluetoothDevice.BOND_BONDED
                        ? "bonded"
                        : bondState == BluetoothDevice.BOND_BONDING
                            ? "bonding"
                            : "none";
                    emitBtPairState(device.getAddress(), stateStr);
                }
            }
        };

        private BluetoothAdapter getAdapter() {
            BluetoothManager bm = (BluetoothManager) getSystemService(Context.BLUETOOTH_SERVICE);
            return bm != null ? bm.getAdapter() : BluetoothAdapter.getDefaultAdapter();
        }

        private boolean hasBtPermissionsInternal() {
            if (Build.VERSION.SDK_INT >= 31) {
                return checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED
                    && checkSelfPermission(Manifest.permission.BLUETOOTH_SCAN) == PackageManager.PERMISSION_GRANTED;
            }
            return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        }

        private void ensureReceiverRegistered() {
            if (receiverRegistered) return;
            IntentFilter filter = new IntentFilter();
            filter.addAction(BluetoothDevice.ACTION_FOUND);
            filter.addAction(BluetoothAdapter.ACTION_DISCOVERY_FINISHED);
            filter.addAction(BluetoothDevice.ACTION_BOND_STATE_CHANGED);
            try {
                if (Build.VERSION.SDK_INT >= 33) {
                    registerReceiver(btReceiver, filter, Context.RECEIVER_EXPORTED);
                } else {
                    registerReceiver(btReceiver, filter);
                }
                receiverRegistered = true;
            } catch (Exception ignored) {
            }
        }

        @JavascriptInterface
        public boolean isNativeAvailable() {
            return true;
        }

        @JavascriptInterface
        public String getStatus() {
            JSONObject obj = new JSONObject();
            BluetoothAdapter adapter = getAdapter();
            boolean supported = adapter != null;
            boolean hasPerms = hasBtPermissionsInternal();
            boolean enabled = false;
            String deviceName = "Android Phone";
            if (adapter != null) {
                try {
                    enabled = adapter.isEnabled();
                    if (hasPerms) {
                        String n = adapter.getName();
                        if (n != null && !n.isEmpty()) deviceName = n;
                    }
                } catch (SecurityException ignored) {
                }
            }
            try {
                obj.put("supported", supported);
                obj.put("enabled", enabled);
                obj.put("hasPermissions", hasPerms);
                obj.put("deviceName", deviceName);
            } catch (Exception ignored) {
            }
            return obj.toString();
        }

        @JavascriptInterface
        public void requestPermissions() {
            runOnUiThread(() -> {
                if (hasBtPermissionsInternal()) {
                    emitBtEvent("permissions_result", "granted");
                    return;
                }
                List<String> needed = new ArrayList<>();
                if (Build.VERSION.SDK_INT >= 31) {
                    if (checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) {
                        needed.add(Manifest.permission.BLUETOOTH_CONNECT);
                    }
                    if (checkSelfPermission(Manifest.permission.BLUETOOTH_SCAN) != PackageManager.PERMISSION_GRANTED) {
                        needed.add(Manifest.permission.BLUETOOTH_SCAN);
                    }
                    if (checkSelfPermission(Manifest.permission.BLUETOOTH_ADVERTISE) != PackageManager.PERMISSION_GRANTED) {
                        needed.add(Manifest.permission.BLUETOOTH_ADVERTISE);
                    }
                } else {
                    if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
                        needed.add(Manifest.permission.ACCESS_FINE_LOCATION);
                    }
                }
                if (needed.isEmpty()) {
                    emitBtEvent("permissions_result", "granted");
                } else {
                    MainActivity.this.requestPermissions(needed.toArray(new String[0]), REQ_BT_PERMISSIONS);
                }
            });
        }

        @JavascriptInterface
        public void enableBluetooth() {
            runOnUiThread(() -> {
                BluetoothAdapter adapter = getAdapter();
                if (adapter == null) {
                    emitBtEvent("error", "Bluetooth is not supported on this device.");
                    return;
                }
                if (!hasBtPermissionsInternal()) {
                    requestPermissions();
                    return;
                }
                try {
                    if (adapter.isEnabled()) {
                        emitBtEvent("bt_enabled", "true");
                        return;
                    }
                    Intent enableIntent = new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE);
                    startActivityForResult(enableIntent, REQ_BT_ENABLE);
                } catch (SecurityException e) {
                    emitBtEvent("error", "Bluetooth permission is required.");
                } catch (Exception e) {
                    emitBtEvent("error", "Unable to prompt Bluetooth enable.");
                }
            });
        }

        @JavascriptInterface
        public void requestDiscoverable() {
            runOnUiThread(() -> {
                if (!hasBtPermissionsInternal()) {
                    requestPermissions();
                    return;
                }
                try {
                    Intent discoverableIntent = new Intent(BluetoothAdapter.ACTION_REQUEST_DISCOVERABLE);
                    discoverableIntent.putExtra(BluetoothAdapter.EXTRA_DISCOVERABLE_DURATION, 300);
                    startActivityForResult(discoverableIntent, REQ_BT_DISCOVERABLE);
                } catch (SecurityException e) {
                    emitBtEvent("error", "Bluetooth advertise permission is required.");
                } catch (Exception e) {
                    emitBtEvent("error", "Could not make device discoverable.");
                }
            });
        }

        @JavascriptInterface
        public String getPairedDevices() {
            JSONArray arr = new JSONArray();
            BluetoothAdapter adapter = getAdapter();
            if (adapter == null || !hasBtPermissionsInternal()) return arr.toString();
            try {
                Set<BluetoothDevice> bonded = adapter.getBondedDevices();
                if (bonded != null) {
                    for (BluetoothDevice dev : bonded) {
                        JSONObject obj = new JSONObject();
                        String n = dev.getName();
                        obj.put("name", (n != null && !n.isEmpty()) ? n : dev.getAddress());
                        obj.put("address", dev.getAddress());
                        obj.put("bonded", true);
                        arr.put(obj);
                    }
                }
            } catch (SecurityException ignored) {
            } catch (Exception ignored) {
            }
            return arr.toString();
        }

        @JavascriptInterface
        public void startDiscovery() {
            BluetoothAdapter adapter = getAdapter();
            if (adapter == null) {
                emitBtEvent("error", "Bluetooth is not supported on this device.");
                return;
            }
            if (!hasBtPermissionsInternal()) {
                requestPermissions();
                return;
            }
            try {
                if (!adapter.isEnabled()) {
                    emitBtEvent("error", "Please turn on Bluetooth first.");
                    return;
                }
                ensureReceiverRegistered();
                if (adapter.isDiscovering()) {
                    adapter.cancelDiscovery();
                }
                boolean started = adapter.startDiscovery();
                if (!started) {
                    emitBtEvent("error", "Could not start Bluetooth device scan.");
                }
            } catch (SecurityException e) {
                emitBtEvent("error", "Bluetooth scan permission denied.");
            }
        }

        @JavascriptInterface
        public void stopDiscovery() {
            BluetoothAdapter adapter = getAdapter();
            if (adapter != null && hasBtPermissionsInternal()) {
                try {
                    if (adapter.isDiscovering()) {
                        adapter.cancelDiscovery();
                    }
                } catch (SecurityException ignored) {
                }
            }
        }

        @JavascriptInterface
        public void pairDevice(final String address) {
            BluetoothAdapter adapter = getAdapter();
            if (adapter == null || !hasBtPermissionsInternal() || address == null) return;
            try {
                ensureReceiverRegistered();
                if (adapter.isDiscovering()) {
                    adapter.cancelDiscovery();
                }
                BluetoothDevice dev = adapter.getRemoteDevice(address.trim());
                if (dev.getBondState() == BluetoothDevice.BOND_BONDED) {
                    emitBtPairState(address, "bonded");
                    return;
                }
                boolean started = dev.createBond();
                if (!started) {
                    emitBtPairState(address, "none");
                    emitBtEvent("error", "Could not start Bluetooth pairing.");
                }
            } catch (SecurityException e) {
                emitBtEvent("error", "Bluetooth permission is required to pair.");
            } catch (Exception e) {
                emitBtEvent("error", "Invalid Bluetooth device address.");
            }
        }

        @JavascriptInterface
        public void startHost() {
            stopAll();
            BluetoothAdapter adapter = getAdapter();
            if (adapter == null) {
                emitBtEvent("error", "Bluetooth is not supported on this device.");
                return;
            }
            if (!hasBtPermissionsInternal()) {
                requestPermissions();
                return;
            }
            try {
                if (!adapter.isEnabled()) {
                    emitBtEvent("error", "Turn on Bluetooth before hosting.");
                    return;
                }
                if (adapter.isDiscovering()) {
                    adapter.cancelDiscovery();
                }
                btServerSocket = adapter.listenUsingRfcommWithServiceRecord(SERVICE_NAME, APEX_BT_UUID);
            } catch (SecurityException e) {
                emitBtEvent("error", "Bluetooth permission denied.");
                return;
            } catch (IOException e) {
                emitBtEvent("error", "Failed to open Bluetooth host channel.");
                return;
            }

            active = true;
            String devName = "Host Phone";
            try {
                if (adapter.getName() != null && !adapter.getName().isEmpty()) {
                    devName = adapter.getName();
                }
            } catch (SecurityException ignored) {
            }
            emitBtEvent("hosted", devName);

            new Thread(() -> {
                try {
                    BluetoothServerSocket ss = btServerSocket;
                    if (ss == null) return;
                    BluetoothSocket client = ss.accept();
                    try { ss.close(); } catch (Exception ignored) {}
                    btServerSocket = null;
                    if (!active || client == null) {
                        if (client != null) client.close();
                        return;
                    }
                    btSocket = client;
                    String peerName = "Player 2";
                    try {
                        if (client.getRemoteDevice() != null && client.getRemoteDevice().getName() != null) {
                            peerName = client.getRemoteDevice().getName();
                        }
                    } catch (SecurityException ignored) {
                    }
                    emitBtEvent("peer_connected", peerName);
                    startBluetoothLoops(client);
                } catch (Exception e) {
                    if (active) {
                        active = false;
                        emitBtEvent("error", "Bluetooth host stopped waiting.");
                    }
                }
            }, "ApexBtAccept").start();
        }

        @JavascriptInterface
        public void connectToDevice(final String address) {
            stopAll();
            BluetoothAdapter adapter = getAdapter();
            if (adapter == null) {
                emitBtEvent("error", "Bluetooth is not supported on this device.");
                return;
            }
            if (!hasBtPermissionsInternal()) {
                requestPermissions();
                return;
            }
            if (address == null || address.trim().isEmpty()) {
                emitBtEvent("error", "Select a Bluetooth device first.");
                return;
            }

            active = true;
            new Thread(() -> {
                try {
                    if (adapter.isDiscovering()) {
                        adapter.cancelDiscovery();
                    }
                    BluetoothDevice dev = adapter.getRemoteDevice(address.trim());
                    BluetoothSocket sock = dev.createRfcommSocketToServiceRecord(APEX_BT_UUID);
                    sock.connect();
                    if (!active) {
                        sock.close();
                        return;
                    }
                    btSocket = sock;
                    String peerName = address.trim();
                    try {
                        if (dev.getName() != null && !dev.getName().isEmpty()) {
                            peerName = dev.getName();
                        }
                    } catch (SecurityException ignored) {
                    }
                    emitBtEvent("connected", peerName);
                    startBluetoothLoops(sock);
                } catch (SecurityException e) {
                    if (active) {
                        active = false;
                        emitBtEvent("error", "Bluetooth connect permission denied.");
                    }
                } catch (Exception e) {
                    if (active) {
                        active = false;
                        emitBtEvent("error", "Could not connect. Make sure Host started Bluetooth game & devices are paired.");
                    }
                }
            }, "ApexBtConnect").start();
        }

        private void startBluetoothLoops(final BluetoothSocket sock) {
            sendQueue.clear();

            new Thread(() -> {
                try {
                    BufferedWriter writer = new BufferedWriter(
                        new OutputStreamWriter(sock.getOutputStream(), StandardCharsets.UTF_8)
                    );
                    while (active && sock.isConnected()) {
                        String line = sendQueue.poll(250, TimeUnit.MILLISECONDS);
                        if (line != null) {
                            writer.write(line);
                            writer.write('\n');
                            while ((line = sendQueue.poll()) != null) {
                                writer.write(line);
                                writer.write('\n');
                            }
                            writer.flush();
                        }
                    }
                } catch (Exception ignored) {
                }
            }, "ApexBtWriter").start();

            new Thread(() -> {
                try {
                    BufferedReader reader = new BufferedReader(
                        new InputStreamReader(sock.getInputStream(), StandardCharsets.UTF_8)
                    );
                    String line;
                    while (active && (line = reader.readLine()) != null) {
                        if (!line.isEmpty()) {
                            emitBtMessage(line);
                        }
                    }
                } catch (Exception ignored) {
                } finally {
                    if (active) {
                        active = false;
                        emitBtEvent("disconnected", "Bluetooth player disconnected.");
                    }
                }
            }, "ApexBtReader").start();
        }

        @JavascriptInterface
        public void sendMessage(final String json) {
            if (!active || btSocket == null || json == null) return;
            if (!sendQueue.offer(json)) {
                sendQueue.poll();
                sendQueue.offer(json);
            }
        }

        @JavascriptInterface
        public void stopAll() {
            active = false;
            stopDiscovery();
            if (receiverRegistered) {
                try { unregisterReceiver(btReceiver); } catch (Exception ignored) {}
                receiverRegistered = false;
            }
            sendQueue.clear();
            if (btSocket != null) {
                try { btSocket.close(); } catch (Exception ignored) {}
                btSocket = null;
            }
            if (btServerSocket != null) {
                try { btServerSocket.close(); } catch (Exception ignored) {}
                btServerSocket = null;
            }
        }
    }

    private static class LocalAssetWebViewClient extends WebViewClient {
        private final AssetManager assets;

        LocalAssetWebViewClient(AssetManager assets) {
            this.assets = assets;
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (uri == null || !APP_HOST.equals(uri.getHost())) {
                return super.shouldInterceptRequest(view, request);
            }

            String path = uri.getPath();
            if (path == null || path.isEmpty() || "/".equals(path)) {
                path = "/index.html";
            }
            if (path.startsWith("/")) {
                path = path.substring(1);
            }
            while (path.startsWith("./")) {
                path = path.substring(2);
            }

            try {
                InputStream is = assets.open("www/" + path);
                String mime = getMimeType(path);
                Map<String, String> headers = new HashMap<>();
                headers.put("Access-Control-Allow-Origin", "*");
                headers.put("Cache-Control", "no-cache");
                return new WebResourceResponse(mime, "UTF-8", 200, "OK", headers, is);
            } catch (IOException e) {
                return super.shouldInterceptRequest(view, request);
            }
        }

        private String getMimeType(String path) {
            String lower = path.toLowerCase();
            if (lower.endsWith(".html")) return "text/html";
            if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript";
            if (lower.endsWith(".css")) return "text/css";
            if (lower.endsWith(".png")) return "image/png";
            if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
            if (lower.endsWith(".svg")) return "image/svg+xml";
            if (lower.endsWith(".json")) return "application/json";
            if (lower.endsWith(".woff2")) return "font/woff2";
            return "application/octet-stream";
        }
    }
}
