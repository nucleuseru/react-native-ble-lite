#import "BleLite.h"

#if __has_include("react_native_ble_lite-Swift.h")
#import "react_native_ble_lite-Swift.h"
#elif __has_include(<react_native_ble_lite/react_native_ble_lite-Swift.h>)
#import <react_native_ble_lite/react_native_ble_lite-Swift.h>
#endif

@interface BleLite () <BleLiteEngineDelegate>
@property(nonatomic, strong) BleLiteEngine *engine;
@end

@implementation BleLite

RCT_EXPORT_MODULE()

- (instancetype)init {
  if (self = [super init]) {
    _engine = [[BleLiteEngine alloc] init];
    _engine.delegate = self;
  }
  return self;
}

- (void)invalidate {
  [_engine destroyWithResolve:^{
  }];
}

- (NSNumber *)isAvailable {
  return @([_engine isAvailable]);
}

- (void)getBluetoothState:(RCTPromiseResolveBlock)resolve
                   reject:(RCTPromiseRejectBlock)reject {
  [_engine getBluetoothStateWithCompletion:^(NSString *state) {
    resolve(state);
  }];
}

- (void)generateKey:(RCTPromiseResolveBlock)resolve
             reject:(RCTPromiseRejectBlock)reject {
  [_engine generateKeyWithResolve:^(NSString *keyBase64) {
    resolve(keyBase64);
  } reject:^(NSString *code, NSString *message) {
    reject(code, message, nil);
  }];
}

- (void)configure:(JS::NativeBleLite::NativeChannelConfig &)config
          resolve:(RCTPromiseResolveBlock)resolve
           reject:(RCTPromiseRejectBlock)reject {
  [_engine configureWithPskBase64:config.pskBase64()
                      serviceUuid:config.serviceUuid()
              reassemblyTimeoutMs:config.reassemblyTimeoutMs()
                 replayWindowSize:config.replayWindowSize()
                          resolve:^{
                            resolve(nil);
                          }
                           reject:^(NSString *code, NSString *message) {
                             reject(code, message, nil);
                           }];
}

- (void)rotateIdentity:(RCTPromiseResolveBlock)resolve
                reject:(RCTPromiseRejectBlock)reject {
  [_engine rotateIdentityWithResolve:^(NSString *senderId) {
    resolve(senderId);
  } reject:^(NSString *code, NSString *message) {
    reject(code, message, nil);
  }];
}

- (void)clearReplayCache:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject {
  [_engine clearReplayCacheWithResolve:^{
    resolve(nil);
  }];
}

- (void)startBroadcast:(NSString *)payloadBase64
               options:(JS::NativeBleLite::NativeBroadcastOptions &)options
               resolve:(RCTPromiseResolveBlock)resolve
                reject:(RCTPromiseRejectBlock)reject {
  [_engine startBroadcastWithPayloadBase64:payloadBase64
                           frameIntervalMs:options.frameIntervalMs()
                               repeatCount:options.repeatCount()
                                     ttlMs:options.ttlMs()
                          preferMultiFrame:options.preferMultiFrame()
                                   resolve:^(NSDictionary *result) {
                                     resolve(result);
                                   }
                                    reject:^(NSString *code, NSString *message) {
                                      reject(code, message, nil);
                                    }];
}

- (void)stopBroadcast:(RCTPromiseResolveBlock)resolve
               reject:(RCTPromiseRejectBlock)reject {
  [_engine stopBroadcastWithResolve:^{
    resolve(nil);
  }];
}

- (void)startScanning:(JS::NativeBleLite::NativeScanOptions &)options
              resolve:(RCTPromiseResolveBlock)resolve
               reject:(RCTPromiseRejectBlock)reject {
  (void)options;
  [_engine startScanningWithResolve:^{
    resolve(nil);
  } reject:^(NSString *code, NSString *message) {
    reject(code, message, nil);
  }];
}

- (void)stopScanning:(RCTPromiseResolveBlock)resolve
              reject:(RCTPromiseRejectBlock)reject {
  [_engine stopScanningWithResolve:^{
    resolve(nil);
  }];
}

- (void)destroy:(RCTPromiseResolveBlock)resolve
         reject:(RCTPromiseRejectBlock)reject {
  [_engine destroyWithResolve:^{
    resolve(nil);
  }];
}

#pragma mark - BleLiteEngineDelegate

- (void)bleLiteDidReceiveMessage:(NSDictionary *)payload {
  [self emitOnMessageReceived:payload];
}

- (void)bleLiteDidChangeBluetoothState:(NSString *)state {
  [self emitOnBluetoothStateChanged:@{@"state" : state}];
}

- (void)bleLiteDidChangeBroadcastState:(NSDictionary *)payload {
  [self emitOnBroadcastStateChanged:payload];
}

- (void)bleLiteDidEmitError:(NSString *)code message:(NSString *)message {
  [self emitOnError:@{@"code" : code, @"message" : message}];
}

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
    (const facebook::react::ObjCTurboModule::InitParams &)params {
  return std::make_shared<facebook::react::NativeBleLiteSpecJSI>(params);
}

@end
