package one.fraterniti.tracker;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.ComponentName;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.core.content.ContextCompat;
import androidx.core.content.pm.PackageInfoCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.android.gms.common.api.ResolvableApiException;
import com.google.android.gms.location.LocationRequest;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.LocationSettingsRequest;
import com.google.android.gms.location.Priority;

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
        e.putString("path", call.getString("path", "/api/attendance/ping"));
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

    /** One-tap Google popup "Turn on device location?"; falls back to the system Location settings page. */
    @PluginMethod
    public void requestLocationSettings(PluginCall call) {
        LocationRequest req = new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 60_000L).build();
        LocationSettingsRequest settingsRequest = new LocationSettingsRequest.Builder().addLocationRequest(req).setAlwaysShow(true).build();
        LocationServices.getSettingsClient(getContext())
                .checkLocationSettings(settingsRequest)
                .addOnSuccessListener(r -> call.resolve())
                .addOnFailureListener(e -> {
                    try {
                        if (e instanceof ResolvableApiException) {
                            ((ResolvableApiException) e).startResolutionForResult(getActivity(), 9001);
                        } else {
                            openLocationSourceSettings();
                        }
                    } catch (Exception ex) {
                        openLocationSourceSettings();
                    }
                    call.resolve(); // the page re-reads permissions() every few seconds, so the result shows up on its own
                });
    }

    private void openLocationSourceSettings() {
        Intent i = new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
    }

    /** One-tap system popup "Allow app to always run in background?"; falls back to the battery settings list. */
    @PluginMethod
    public void requestBatteryExemption(PluginCall call) {
        Context c = getContext();
        try {
            Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + c.getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            c.startActivity(i);
        } catch (Exception e) {
            Intent i = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            c.startActivity(i);
        }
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

    /** App version and phone brand: the page uses them for the "new version" banner and the extra brand step. */
    @PluginMethod
    public void info(PluginCall call) {
        Context c = getContext();
        JSObject o = new JSObject();
        try {
            PackageInfo pi = c.getPackageManager().getPackageInfo(c.getPackageName(), 0);
            o.put("versionName", pi.versionName == null ? "" : pi.versionName);
            o.put("versionCode", PackageInfoCompat.getLongVersionCode(pi));
        } catch (Exception e) {
            o.put("versionName", "");
            o.put("versionCode", 0);
        }
        o.put("manufacturer", Build.MANUFACTURER == null ? "" : Build.MANUFACTURER);
        o.put("sdk", Build.VERSION.SDK_INT);
        call.resolve(o);
    }

    /**
     * Phone makers hide "Autostart" / "high background power" in their own security apps and change the screen names between software
     * versions. These are the commonly used ones (from public lists, not all verified on real phones): try each, the first that opens wins,
     * and the app's own settings page is the fallback. The result says which one opened so a failure can be diagnosed.
     */
    private static final String[][] AUTOSTART_SCREENS = {
        {"com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"},
        {"com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity"},
        {"com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager"},
        {"com.vivo.abe", "com.vivo.applicationbehaviorengine.ui.ExcessivePowerManagerActivity"},
        {"com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"},
        {"com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity"},
        {"com.oppo.safe", "com.oppo.safe.permission.startup.StartupAppListActivity"},
        {"com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"},
        {"com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"},
        {"com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity"},
        {"com.oneplus.security", "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity"},
    };

    @PluginMethod
    public void openAutostart(PluginCall call) {
        Context c = getContext();
        JSObject o = new JSObject();
        for (String[] s : AUTOSTART_SCREENS) {
            try {
                Intent i = new Intent();
                i.setComponent(new ComponentName(s[0], s[1]));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                c.startActivity(i);
                o.put("opened", s[0]);
                call.resolve(o);
                return;
            } catch (Exception ignored) {
                // not on this phone / not allowed to open: try the next one
            }
        }
        Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + c.getPackageName()));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        c.startActivity(i);
        o.put("opened", "app-settings");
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
