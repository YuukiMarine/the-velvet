package com.pgt.app;

import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.WebSettings;
import android.webkit.WebView;

import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.OnApplyWindowInsetsListener;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        dropUsedLink(savedInstanceState != null);
        // 小组件快照通道（PRD_V2.6 §8）。必须在 super.onCreate 之前注册，
        // 否则 Bridge 已经建好了插件表，registerPlugin 不会被采纳。
        registerPlugin(VelvetWidgetPlugin.class);
        // 一起进步 · 后台刷新（v2.7.0.6）：网页侧推登录凭据 / 开关过来，见 PactRefresh
        registerPlugin(PactRefreshPlugin.class);
        // 第 29 批：沉浸式系统栏 / 加到日历与闹钟 / AI 后台续命
        registerPlugin(SystemBarsPlugin.class);
        registerPlugin(SystemCalendarPlugin.class);
        registerPlugin(BackgroundKeepAlivePlugin.class);
        // 第 30 批：响应系统静音模式（铃声模式 → 网页压声）
        registerPlugin(SystemAudioPlugin.class);
        // 第 38 批 x：逆境试炼的通知栏 / 锁屏倒计时、数离开、严格模式、屏幕常亮
        registerPlugin(VelvetTrialPlugin.class);
        // 第 38 批 kk：手机自带的计步（默认关，设置页「步数和运动」里开）
        registerPlugin(VelvetHealthPlugin.class);
        super.onCreate(savedInstanceState);

        // 关掉 WebView 缩放（v2.7，用户上报「安卓设置页双指能把整页放大」）。
        // Capacitor 自己从不碰这几项，走的是 WebView 默认值；而网页层的
        // viewport `user-scalable=no` 在 Chromium 上会被**故意忽略**（无障碍口径），
        // 所以 APK 这一侧必须在原生把缩放关死。iOS 侧对应的是 WKWebView 认 meta。
        // super.onCreate 之后 bridge 才建好，取 WebView 必须在这之后。
        WebSettings settings = getBridge().getWebView().getSettings();
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);

        coverFirstFrame();
        setupEdgeToEdge();
    }

    /**
     * 网页画出第一帧之前，WebView 自己是一块白：夹在近黑的启动画面和开屏中间，打开时会白闪一下。
     * 先垫成启动画面那个颜色，第一页载好了再还成白（往后它只在键盘收起、转屏时露一下，照旧）。
     */
    private void coverFirstFrame() {
        getBridge().getWebView().setBackgroundColor(ContextCompat.getColor(this, R.color.velvetLaunch));
        getBridge().addWebViewListener(new WebViewListener() {
            @Override
            public void onPageLoaded(WebView webView) {
                webView.setBackgroundColor(Color.WHITE);
            }
        });
    }

    /**
     * 月历组件点的那一天（velvet://day/…，第 38 批 hh）只算一次：从「最近任务」回来、界面被系统重建时，
     * 系统会把当初那个 intent 原样再送一遍，不收掉的话每次回来都会跳到那天。
     */
    private void dropUsedLink(boolean rebuilt) {
        Intent i = getIntent();
        if (i == null || i.getData() == null || !"velvet".equals(i.getData().getScheme())) return;
        if (rebuilt || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) {
            setIntent(new Intent(this, MainActivity.class).setAction(Intent.ACTION_MAIN));
        }
    }

    /**
     * App 自己打开的相册 / 文件选择器 / 相机：人还在用这个 App，试炼不能算他「离开」（第 38 批 x）。
     * 插件、网页里的文件框走的都是这一个入口。
     */
    @Override
    @SuppressWarnings("deprecation")
    public void startActivityForResult(Intent intent, int requestCode, Bundle options) {
        VelvetTrial.excuse();
        super.startActivityForResult(intent, requestCode, options);
    }

    /**
     * 沉浸式（第 29 批 · PRD §24.19 C）：状态栏 / 导航栏透明，WebView 铺到屏幕边；
     * 系统栏的高度通过 SystemBars 插件推给网页（网页按 CSS 变量避让，底导下面那条按频道上色 = 三键导航也有实底）；
     * 键盘弹起时把键盘高度做成 WebView 的底外边距（等效以前的 adjustResize，网页里的键盘逻辑不用改），
     * 同时推给网页的 bottom 给 0（键盘盖住了导航栏，再留导航栏那条就是空档）。
     * 手机横过来时三键在屏幕左边 / 右边：那一侧也做成外边距，左侧栏才不会被三个键盖住（第 39 批）。
     */
    private void setupEdgeToEdge() {
        final Window window = getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, false);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            // 系统默认会给透明导航栏垫一层半透明对比底，三键导航上会糊成一条灰——网页自己画实底
            window.setNavigationBarContrastEnforced(false);
            window.setStatusBarContrastEnforced(false);
        }
        final View webView = getBridge().getWebView();
        ViewCompat.setOnApplyWindowInsetsListener(webView, new OnApplyWindowInsetsListener() {
            @Override
            public WindowInsetsCompat onApplyWindowInsets(View v, WindowInsetsCompat insets) {
                Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars());
                Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
                boolean imeVisible = insets.isVisible(WindowInsetsCompat.Type.ime()) && ime.bottom > 0;
                // 必须是外边距：WebView 的网页视口按 View 的整个宽高算、不认 padding，
                // 第 29 批用 setPadding 时网页根本不知道键盘弹起来了，贴底的输入框（助手、记录抽屉）全被盖住（第 33 批）。
                // 外边距让 WebView 真的变矮，innerHeight / visualViewport 跟着缩。父布局是 CoordinatorLayout，值不变不重设。
                int imeBottom = imeVisible ? ime.bottom : 0;
                ViewGroup.LayoutParams lp = v.getLayoutParams();
                if (lp instanceof ViewGroup.MarginLayoutParams) {
                    ViewGroup.MarginLayoutParams mlp = (ViewGroup.MarginLayoutParams) lp;
                    if (mlp.bottomMargin != imeBottom || mlp.leftMargin != bars.left || mlp.rightMargin != bars.right) {
                        mlp.bottomMargin = imeBottom;
                        mlp.leftMargin = bars.left;
                        mlp.rightMargin = bars.right;
                        v.setLayoutParams(mlp);
                    }
                }
                SystemBarsPlugin.setSideNav(window, v, bars.left > 0 || bars.right > 0);
                SystemBarsPlugin.publish(v, bars.top, imeVisible ? 0 : bars.bottom, imeVisible);
                return WindowInsetsCompat.CONSUMED;
            }
        });
        ViewCompat.requestApplyInsets(webView);
    }
}
