package app.sastakahan;

import android.content.ActivityNotFoundException;
import android.content.ClipDescription;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.location.Address;
import android.location.Geocoder;
import android.net.Uri;
import android.os.Build;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.common.moduleinstall.ModuleInstall;
import com.google.android.gms.common.moduleinstall.ModuleInstallRequest;
import com.google.mlkit.vision.barcode.common.Barcode;
import com.google.mlkit.vision.codescanner.GmsBarcodeScanner;
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions;
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning;
import java.util.List;
import java.util.Locale;

/**
 * Small native helpers for src/native.ts: open a product in the shop's own app,
 * scan a barcode, log in to a shop inside the app (beta), read a shop's page in a
 * hidden browser, and turn a pincode / area into a delivery location.
 */
@CapacitorPlugin(name = "Tools")
public class ToolsPlugin extends Plugin {

    /** The hidden page open right now, if any (the app opens one at a time). UI thread only. */
    private PageReader reader;

    /** Open a product link in the shop's app, where the user is logged in and sees their own coupons. */
    @PluginMethod
    public void openInApp(PluginCall call) {
        String url = call.getString("url");
        if (url == null) {
            call.reject("url required");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        String pkg = call.getString("package");
        if (pkg != null) intent.setPackage(pkg);
        JSObject ret = new JSObject();
        try {
            getContext().startActivity(intent);
            ret.put("opened", true);
        } catch (ActivityNotFoundException e) {
            ret.put("opened", false); // the shop's app isn't installed
        }
        call.resolve(ret);
    }

    /**
     * Is there text on the clipboard, and since when? Reads only the description: reading the text itself makes
     * Android 12+ show "SastaKahan pasted from your clipboard", so the app reads it only when it's new.
     */
    @PluginMethod
    public void clipInfo(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            ClipboardManager cm = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
            ClipDescription d = cm == null ? null : cm.getPrimaryClipDescription();
            boolean text = d != null && (d.hasMimeType(ClipDescription.MIMETYPE_TEXT_PLAIN) || d.hasMimeType(ClipDescription.MIMETYPE_TEXT_HTML));
            ret.put("hasText", text);
            if (d != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) ret.put("timestamp", d.getTimestamp());
        } catch (RuntimeException e) {
            ret.put("hasText", false);
        }
        call.resolve(ret);
    }

    /** Google's barcode scanner screen (Play services): no camera permission needed. */
    @PluginMethod
    public void scanBarcode(PluginCall call) {
        GmsBarcodeScannerOptions options = new GmsBarcodeScannerOptions.Builder()
            .setBarcodeFormats(Barcode.FORMAT_EAN_13, Barcode.FORMAT_EAN_8, Barcode.FORMAT_UPC_A, Barcode.FORMAT_UPC_E)
            .build();
        GmsBarcodeScanner scanner = GmsBarcodeScanning.getClient(getActivity(), options);
        scanner
            .startScan()
            .addOnSuccessListener(barcode -> {
                JSObject ret = new JSObject();
                ret.put("code", barcode.getRawValue());
                call.resolve(ret);
            })
            .addOnCanceledListener(() -> call.reject("canceled", "CANCELED"))
            .addOnFailureListener(e -> {
                // First use on a sideloaded install: the scanner module isn't on the phone yet. Ask Play services for it.
                ModuleInstall.getClient(getContext()).installModules(ModuleInstallRequest.newBuilder().addApi(scanner).build());
                call.reject(e.getMessage() == null ? "scanner unavailable" : e.getMessage(), "UNAVAILABLE");
            });
    }

    /** The shop's login page in an in-app browser; its cookies are the ones the app's price checks send. */
    @PluginMethod
    public void openLogin(PluginCall call) {
        String url = call.getString("url");
        if (url == null) {
            call.reject("url required");
            return;
        }
        Intent intent = new Intent(getContext(), LoginActivity.class);
        intent.putExtra("url", url);
        intent.putExtra("title", call.getString("title", ""));
        intent.putExtra("done", call.getString("done", "Done"));
        intent.putExtra("userAgent", call.getString("userAgent"));
        startActivityForResult(call, intent, "loginClosed");
    }

    @ActivityCallback
    private void loginClosed(PluginCall call, ActivityResult result) {
        if (call != null) call.resolve();
    }

    /** Log out of a shop: expire its cookies, both host-only and domain-wide (".amazon.in") ones. */
    @PluginMethod
    public void clearCookies(PluginCall call) {
        String url = call.getString("url");
        String domain = call.getString("domain");
        if (url == null) {
            call.reject("url required");
            return;
        }
        CookieManager cookies = CookieManager.getInstance();
        String all = cookies.getCookie(url);
        if (all != null) {
            for (String part : all.split(";")) {
                String name = part.split("=", 2)[0].trim();
                if (name.isEmpty()) continue;
                cookies.setCookie(url, name + "=; Max-Age=0; Path=/");
                if (domain != null) cookies.setCookie(url, name + "=; Max-Age=0; Path=/; Domain=" + domain);
            }
        }
        cookies.flush();
        call.resolve();
    }

    /** Cookie values the app holds for a URL (shared by the WebViews and the native HTTP requests). */
    @PluginMethod
    public void getCookies(PluginCall call) {
        String url = call.getString("url");
        if (url == null) {
            call.reject("url required");
            return;
        }
        JSObject ret = new JSObject();
        String all = CookieManager.getInstance().getCookie(url);
        if (all != null) {
            for (String part : all.split(";")) {
                String[] kv = part.split("=", 2);
                if (kv.length == 2 && !kv[0].trim().isEmpty()) ret.put(kv[0].trim(), kv[1].trim());
            }
        }
        call.resolve(ret);
    }

    /** Open a shop's page in a hidden browser and report its search results (see PageReader). */
    @PluginMethod
    public void readPage(PluginCall call) {
        if (call.getString("url") == null) {
            call.reject("url required");
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                ViewGroup parent = (ViewGroup) getBridge().getWebView().getParent();
                reader = new PageReader(getActivity(), parent, call);
                reader.start();
            } catch (RuntimeException e) {
                // e.g. no WebView on this phone: the site just shows "check yourself"
                call.reject(String.valueOf(e.getMessage()), "UNAVAILABLE");
            }
        });
    }

    /** Stop the page being read (the user stopped the search or started another one). */
    @PluginMethod
    public void stopPage(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (reader != null) reader.stop();
            reader = null;
            call.resolve();
        });
    }

    /** Pincode or area name → places with coordinates, using the phone's own geocoder. */
    @PluginMethod
    public void geocode(PluginCall call) {
        String query = call.getString("query");
        if (query == null || query.trim().isEmpty()) {
            call.reject("query required");
            return;
        }
        if (!Geocoder.isPresent()) {
            call.reject("no geocoder on this phone", "UNAVAILABLE");
            return;
        }
        int max = call.getInt("max", 5);
        new Thread(() -> {
            try {
                @SuppressWarnings("deprecation")
                List<Address> found = new Geocoder(getContext(), Locale.forLanguageTag("en-IN")).getFromLocationName(query, max);
                call.resolve(places(found));
            } catch (Exception e) {
                call.reject(String.valueOf(e.getMessage()), "UNAVAILABLE");
            }
        }).start();
    }

    /** Coordinates (from "Use my location") → pincode and area name. */
    @PluginMethod
    public void reverseGeocode(PluginCall call) {
        Double lat = call.getDouble("lat");
        Double lng = call.getDouble("lng");
        if (lat == null || lng == null) {
            call.reject("lat and lng required");
            return;
        }
        if (!Geocoder.isPresent()) {
            call.reject("no geocoder on this phone", "UNAVAILABLE");
            return;
        }
        new Thread(() -> {
            try {
                @SuppressWarnings("deprecation")
                List<Address> found = new Geocoder(getContext(), Locale.forLanguageTag("en-IN")).getFromLocation(lat, lng, 1);
                call.resolve(places(found));
            } catch (Exception e) {
                call.reject(String.valueOf(e.getMessage()), "UNAVAILABLE");
            }
        }).start();
    }

    private static JSObject places(List<Address> found) {
        JSArray list = new JSArray();
        if (found != null) {
            for (Address a : found) {
                if (!a.hasLatitude() || !a.hasLongitude()) continue;
                JSObject p = new JSObject();
                p.put("lat", a.getLatitude());
                p.put("lng", a.getLongitude());
                p.put("pincode", a.getPostalCode());
                p.put("area", a.getSubLocality() != null ? a.getSubLocality() : a.getFeatureName());
                p.put("city", a.getLocality() != null ? a.getLocality() : a.getSubAdminArea());
                p.put("state", a.getAdminArea());
                p.put("country", a.getCountryCode());
                list.put(p);
            }
        }
        JSObject ret = new JSObject();
        ret.put("results", list);
        return ret;
    }
}
