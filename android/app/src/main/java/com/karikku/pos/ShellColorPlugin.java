package com.karikku.pos;

import android.graphics.Color;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Colours the window behind the WebView. On WebView < 140 Capacitor pads the
 * page clear of the status and navigation bars, and this colour shows in
 * those strips; the web app sets it to match the bar beneath.
 */
@CapacitorPlugin(name = "ShellColor")
public class ShellColorPlugin extends Plugin {

    @PluginMethod
    public void setColor(PluginCall call) {
        String value = call.getString("color");
        final int color;
        try {
            color = Color.parseColor(value);
        } catch (IllegalArgumentException | NullPointerException error) {
            call.reject("Expected a colour like #ffffff");
            return;
        }
        getActivity().runOnUiThread(() -> {
            getActivity().getWindow().getDecorView().setBackgroundColor(color);
            call.resolve();
        });
    }
}
