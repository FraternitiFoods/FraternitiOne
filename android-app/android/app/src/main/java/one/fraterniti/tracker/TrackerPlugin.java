package one.fraterniti.tracker;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** The page's only door to the native tracker. All real work happens in TrackerService. */
@CapacitorPlugin(
        name = "Tracker",
        permissions = {
            @Permission(alias = "location", strings = {Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}),
            @Permission(alias = "background", strings = {Manifest.permission.ACCESS_BACKGROUND_LOCATION}),
            @Permission(alias = "notifications", strings = {"android.permission.POST_NOTIFICATIONS"})
        })
public class TrackerPlugin extends Plugin {

    private JSObject permissionSnapshot() {
        Context c = getContext();
        JSObject o = new JSObject();
        o.put("location", getPermissionState("location") == PermissionState.GRANTED);
        o.put("background", Build.VERSION.SDK_INT < 29 || getPermissionState("background") == PermissionState.GRANTED);
        o.put("notifications", Build.VERSION.SDK_INT < 33 || getPermissionState("notifications") == PermissionState.GRANTED);
        LocationManager lm = (LocationManager) c.getSystemService(Context.LOCATION_SERVICE);
        o.put("gpsOn", lm != null && (Build.VERSION.SDK_INT < 28 || lm.isLocationEnabled()));
        PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
        o.put("batteryUnrestricted", pm != null && pm.isIgnoringBatteryOptimizations(c.getPackageName()));
        return o;
    }

    @PluginMethod
    public void permissions(PluginCall call) {
        call.resolve(permissionSnapshot());
    }

    @PluginMethod
    public void requestLocation(PluginCall call) {
        if (getPermissionState("location") == PermissionState.GRANTED) {
            call.resolve(permissionSnapshot());
        } else {
            requestPermissionForAlias("location", call, "permissionResult");
        }
    }

    /** Android asks for "Allow all the time" separately and only after the normal location permission. */
    @PluginMethod
    public void requestBackground(PluginCall call) {
        if (Build.VERSION.SDK_INT < 29 || getPermissionState("background") == PermissionState.GRANTED) {
            call.resolve(permissionSnapshot());
        } else {
            requestPermissionForAlias("background", call, "permissionResult");
        }
    }

    @PluginMethod
    public void requestNotifications(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33 || getPermissionState("notifications") == PermissionState.GRANTED) {
            call.resolve(permissionSnapshot());
        } else {
            requestPermissionForAlias("notifications", call, "permissionResult");
        }
    }

    @PermissionCallback
    private void permissionResult(PluginCall call) {
        call.resolve(permissionSnapshot());
    }

    @PluginMethod
    public void start(PluginCall call) {
        String url = call.getString("url", "").trim();
        if (url.endsWith("/")) url = url.substring(0, url.length() - 1);
        if (url.isEmpty()) {
            call.reject("url is required");
            return;
        }
        Context c = getContext();
        if (ContextCompat.checkSelfPermission(c, Manifest.permission.ACCESS_FINE_LOCATION) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            call.reject("Location permission is missing", "NOT_AUTHORIZED");
            return;
        }
        SharedPreferences.Editor e = TrackerStore.prefs(c).edit();
        e.putString("url", url);
        e.putString("token", call.getString("token", ""));
        e.putInt("distanceM", call.getInt("distanceM", 50));
        e.putInt("heartbeatSec", call.getInt("heartbeatSec", 300));
        e.putInt("intervalSec", call.getInt("intervalSec", 60));
        e.putBoolean("enabled", true);
        e.putInt("sent", 0);
        e.putInt("failed", 0);
        e.putString("lastError", "");
        e.apply();
        ContextCompat.startForegroundService(c, new Intent(c, TrackerService.class));
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Context c = getContext();
        TrackerStore.prefs(c).edit().putBoolean("enabled", false).apply();
        c.stopService(new Intent(c, TrackerService.class));
        call.resolve();
    }

    @PluginMethod
    public void status(PluginCall call) {
        Context c = getContext();
        SharedPreferences p = TrackerStore.prefs(c);
        JSObject o = new JSObject();
        o.put("enabled", p.getBoolean("enabled", false));
        o.put("sent", p.getInt("sent", 0));
        o.put("failed", p.getInt("failed", 0));
        o.put("queued", TrackerStore.size(c));
        o.put("lastFixAt", p.getLong("lastFixAt", 0));
        o.put("lastSendAt", p.getLong("lastSendAt", 0));
        o.put("lastError", p.getString("lastError", ""));
        call.resolve(o);
    }

    @PluginMethod
    public void openBatterySettings(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }
}
