package one.fraterniti.tracker;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.FileReader;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * Everything the tracking service and the plugin share: settings, counters and the offline queue.
 * The queue is a plain file (one JSON point per line) so it survives the app being swiped away or the phone restarting.
 */
final class TrackerStore {
    private static final String PREFS = "tracker";
    private static final String QUEUE_FILE = "tracker-queue.jsonl";
    private static final long MAX_QUEUE_BYTES = 400_000;

    private TrackerStore() {}

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static File file(Context c) {
        return new File(c.getFilesDir(), QUEUE_FILE);
    }

    static synchronized void append(Context c, String line) {
        File f = file(c);
        if (f.length() > MAX_QUEUE_BYTES) drop(c, 200); // phone offline for hours: forget the oldest points, never grow forever
        try (FileOutputStream out = new FileOutputStream(f, true)) {
            out.write((line + "\n").getBytes(StandardCharsets.UTF_8));
        } catch (IOException e) {
            setError(c, "queue write: " + e.getMessage());
        }
    }

    static synchronized List<String> peek(Context c, int n) {
        List<String> lines = new ArrayList<>();
        File f = file(c);
        if (!f.exists()) return lines;
        try (BufferedReader r = new BufferedReader(new FileReader(f))) {
            String s;
            while (lines.size() < n && (s = r.readLine()) != null) {
                if (!s.isEmpty()) lines.add(s);
            }
        } catch (IOException e) {
            setError(c, "queue read: " + e.getMessage());
        }
        return lines;
    }

    static synchronized void drop(Context c, int n) {
        File f = file(c);
        if (!f.exists()) return;
        List<String> keep = new ArrayList<>();
        try (BufferedReader r = new BufferedReader(new FileReader(f))) {
            String s;
            int i = 0;
            while ((s = r.readLine()) != null) {
                if (s.isEmpty()) continue;
                if (i++ >= n) keep.add(s);
            }
        } catch (IOException e) {
            setError(c, "queue read: " + e.getMessage());
            return;
        }
        try (FileOutputStream out = new FileOutputStream(f, false)) {
            for (String s : keep) out.write((s + "\n").getBytes(StandardCharsets.UTF_8));
        } catch (IOException e) {
            setError(c, "queue write: " + e.getMessage());
        }
    }

    static synchronized int size(Context c) {
        return peek(c, Integer.MAX_VALUE).size();
    }

    static void setError(Context c, String message) {
        prefs(c).edit().putString("lastError", message).apply();
    }

    static void addCount(Context c, String key, int by) {
        SharedPreferences p = prefs(c);
        p.edit().putInt(key, p.getInt(key, 0) + by).apply();
    }
}
