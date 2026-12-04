package ly.azzubair.miyar;

import android.content.Context;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        WebView webView = getBridge().getWebView();
        webView.addJavascriptInterface(new PrintBridge(this, webView), "MiyarAndroid");
    }

    /**
     * Android WebView has no working window.print(). This small bridge sends
     * the current report to the system print service, which also offers
     * "Save as PDF".
     */
    public static class PrintBridge {
        private final Context context;
        private final WebView webView;

        PrintBridge(Context context, WebView webView) {
            this.context = context;
            this.webView = webView;
        }

        @JavascriptInterface
        public void print() {
            webView.post(() -> {
                PrintManager manager = (PrintManager) context.getSystemService(Context.PRINT_SERVICE);
                if (manager == null) return;
                String jobName = context.getString(R.string.app_name) + " - Miyar";
                PrintDocumentAdapter adapter = webView.createPrintDocumentAdapter(jobName);
                manager.print(jobName, adapter, new PrintAttributes.Builder().build());
            });
        }
    }
}
