#import "BleLite.h"

@implementation BleLite

RCT_EXPORT_MODULE()

- (NSNumber *)isAvailable {
  return @(NO);
}

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
    (const facebook::react::ObjCTurboModule::InitParams &)params {
  return std::make_shared<facebook::react::NativeBleLiteSpecJSI>(params);
}

@end
