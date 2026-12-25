#import <Foundation/Foundation.h>
#import <Capacitor/Capacitor.h>

// 步数和运动（第 38 批 kk）：把 Swift 侧的方法暴露给网页侧 registerPlugin('VelvetHealth')
CAP_PLUGIN(VelvetHealthPlugin, "VelvetHealth",
           CAP_PLUGIN_METHOD(state, CAPPluginReturnPromise);
           CAP_PLUGIN_METHOD(turn, CAPPluginReturnPromise);
           CAP_PLUGIN_METHOD(read, CAPPluginReturnPromise);
           CAP_PLUGIN_METHOD(openSettings, CAPPluginReturnPromise);
)
