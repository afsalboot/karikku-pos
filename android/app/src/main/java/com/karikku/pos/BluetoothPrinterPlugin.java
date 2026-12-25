package com.karikku.pos;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothClass;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.Context;
import android.os.Build;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.IOException;
import java.io.OutputStream;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Sends ready-made receipt bytes to a printer already paired in Android's
 * Bluetooth settings. The web app builds the bytes (src/lib/escpos.js).
 */
@CapacitorPlugin(
    name = "BluetoothPrinter",
    permissions = { @Permission(alias = "connect", strings = { Manifest.permission.BLUETOOTH_CONNECT }) }
)
public class BluetoothPrinterPlugin extends Plugin {

    // The standard "serial port" service every classic receipt printer offers.
    private static final UUID SERIAL = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private static final int CHUNK = 1024;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();

    @Override
    protected void handleOnDestroy() {
        worker.shutdown();
    }

    @PluginMethod
    public void list(PluginCall call) {
        withPermission(call);
    }

    @PluginMethod
    public void print(PluginCall call) {
        withPermission(call);
    }

    // Android 12 and later ask the person; older versions allow it on install.
    private void withPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && getPermissionState("connect") != PermissionState.GRANTED) {
            requestPermissionForAlias("connect", call, "permissionAnswered");
            return;
        }
        run(call);
    }

    @PermissionCallback
    private void permissionAnswered(PluginCall call) {
        if (getPermissionState("connect") == PermissionState.GRANTED) run(call);
        else call.reject("Allow Nearby devices for Karikku POS in Android settings to use the printer");
    }

    private void run(PluginCall call) {
        BluetoothManager manager = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        BluetoothAdapter adapter = manager == null ? null : manager.getAdapter();
        if (adapter == null) {
            call.reject("This device has no Bluetooth");
            return;
        }
        if (!adapter.isEnabled()) {
            call.reject("Turn on Bluetooth and try again");
            return;
        }
        if ("list".equals(call.getMethodName())) listPaired(call, adapter);
        else worker.execute(() -> send(call, adapter));
    }

    @SuppressLint("MissingPermission")
    private void listPaired(PluginCall call, BluetoothAdapter adapter) {
        JSArray printers = new JSArray();
        for (BluetoothDevice device : adapter.getBondedDevices()) {
            BluetoothClass kind = device.getBluetoothClass();
            JSObject row = new JSObject();
            row.put("name", device.getName() == null ? device.getAddress() : device.getName());
            row.put("address", device.getAddress());
            row.put("printer", kind != null && kind.getMajorDeviceClass() == BluetoothClass.Device.Major.IMAGING);
            printers.put(row);
        }
        JSObject result = new JSObject();
        result.put("printers", printers);
        call.resolve(result);
    }

    @SuppressLint("MissingPermission")
    private void send(PluginCall call, BluetoothAdapter adapter) {
        String address = call.getString("address"), data = call.getString("data");
        if (data == null || !BluetoothAdapter.checkBluetoothAddress(address)) {
            call.reject("Choose the printer again");
            return;
        }
        byte[] bytes;
        try {
            bytes = Base64.decode(data, Base64.DEFAULT);
        } catch (IllegalArgumentException error) {
            call.reject("The receipt could not be read");
            return;
        }
        BluetoothSocket socket = null;
        try {
            socket = connect(adapter.getRemoteDevice(address));
        } catch (IOException | SecurityException error) {
            call.reject("The printer did not answer. Check that it is on and close by");
            return;
        }
        try (BluetoothSocket open = socket) {
            OutputStream out = open.getOutputStream();
            for (int at = 0; at < bytes.length; at += CHUNK) out.write(bytes, at, Math.min(CHUNK, bytes.length - at));
            out.flush();
            // Closing at once can cut off what the printer has not taken yet.
            Thread.sleep(Math.min(4000, 400 + bytes.length / 16));
            call.resolve();
        } catch (IOException error) {
            call.reject("The connection to the printer was lost. Check the paper before printing again");
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            call.resolve();
        }
    }

    @SuppressLint("MissingPermission")
    private BluetoothSocket connect(BluetoothDevice device) throws IOException {
        BluetoothSocket socket = device.createRfcommSocketToServiceRecord(SERIAL);
        try {
            socket.connect();
            return socket;
        } catch (IOException first) {
            socket.close();
        }
        // Some low-cost printers only accept a connection without encryption.
        socket = device.createInsecureRfcommSocketToServiceRecord(SERIAL);
        try {
            socket.connect();
            return socket;
        } catch (IOException second) {
            socket.close();
            throw second;
        }
    }
}
