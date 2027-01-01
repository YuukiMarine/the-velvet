#import <Foundation/Foundation.h>
#import <Capacitor/Capacitor.h>

// Capacitor 5 的插件注册宏：把 Swift 侧的 @objc 方法暴露给 JS 的 registerPlugin('VelvetWidget')
CAP_PLUGIN(VelvetWidgetPlugin, "VelvetWidget",
           CAP_PLUGIN_METHOD(push, CAPPluginReturnPromise);
           CAP_PLUGIN_METHOD(ticks, CAPPluginReturnPromise);
           CAP_PLUGIN_METHOD(settleTicks, CAPPluginReturnPromise);
           CAP_PLUGIN_METHOD(placed, CAPPluginReturnPromise);
           CAP_PLUGIN_METHOD(desk, CAPPluginReturnPromise);
           CAP_PLUGIN_METHOD(pin, CAPPluginReturnPromise);
           CAP_PLUGIN_METHOD(sky, CAPPluginReturnPromise);
           CAP_PLUGIN_METHOD(skyState, CAPPluginReturnPromise);
)
