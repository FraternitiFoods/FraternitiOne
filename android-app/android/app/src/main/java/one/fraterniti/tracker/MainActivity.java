package one.fraterniti.tracker;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import java.net.HttpURLConnection;
import java.net.URL;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(TrackerPlugin.class); // must come before super.onCreate
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        warmUpServer();
    }

    /**
     * Wakes the server and its (sleeping) database while the page is still loading: one tiny request per app start, in the
     * background, so the first screen does not pay the cold-start wait. Only when a person opens the app, never on a timer.
     */
    private void warmUpServer() {
        final String base;
        try {
            base = getBridge().getConfig().getServerUrl();
        } catch (Exception e) {
            return;
        }
        if (base == null || base.isEmpty()) return;
        new Thread(() -> {
            HttpURLConnection c = null;
            try {
                c = (HttpURLConnection) new URL(base.replaceAll("/+$", "") + "/api/health").openConnection();
                c.setConnectTimeout(8_000);
                c.setReadTimeout(20_000);
                c.getResponseCode();
            } catch (Exception ignored) {
                // best effort: the page itself still loads normally
            } finally {
                if (c != null) c.disconnect();
            }
        }, "warm-up").start();
    }
}
