# Keep JS bridge methods exposed to WebView
-keepattributes JavascriptInterface
-keepclassmembers class com.momentum.app.MainActivity$MomentumJsBridge {
    @android.webkit.JavascriptInterface <methods>;
}
