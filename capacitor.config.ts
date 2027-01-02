import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.pgt.app',
  appName: '靛蓝色房间',
  webDir: 'dist',
  server: {
    androidScheme: 'https'
  },
  ios: {
    /**
     * iPad 上 WKWebView 默认按「桌面版网站」渲染（UA 报成 Mac、viewport 的缩放锁可能不生效、能双指缩放），
     * 强制移动版：和 iPhone 同一套行为，宽屏布局 / 手机布局铺满都靠 viewport 才算得准（第 20 批）。
     */
    preferredContentMode: 'mobile',
    /**
     * 网页画出第一帧之前，露在外面的是 WKWebView 自己的底色。不配这个，Capacitor 给的是系统底色，
     * 浅色模式下就是：深紫的启动图 → 白一下 → 开屏。这里填启动图（Splash.imageset）的底色，直接接上；
     * 网页画好以后由 AppDelegate.swift 的 SceneDelegate 换回系统底色。
     * ⚠️ 改完要跑一次 `npx cap sync ios`。
     */
    backgroundColor: '#140b28',
  },
  plugins: {
    LocalNotifications: {
      /**
       * 通知栏小图标。不配这个，Capacitor 会退回彩色的 launcher mipmap，
       * 而 Android 只取小图标的 alpha 通道——彩色图进去出来就是一坨白方块，
       * 表现为「推送没有软件图标」。
       * 资源见 android/app/src/main/res/drawable/ic_stat_velvet.xml（纯白剪影 + 透明底）。
       *
       * ⚠️ 改完要跑一次 `npx cap sync android`：这份配置是构建时拷进
       * android/app/src/main/assets/capacitor.config.json 的，不同步等于没改。
       */
      smallIcon: 'ic_stat_velvet',
      /** 状态栏图标 / 展开后标题的着色 */
      iconColor: '#8B5CF6',
    },
  },
};

export default config;
