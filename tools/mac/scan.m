#import <Foundation/Foundation.h>
#import <IOBluetooth/IOBluetooth.h>
#import <CoreBluetooth/CoreBluetooth.h>

@interface Probe : NSObject <IOBluetoothDeviceInquiryDelegate,CBCentralManagerDelegate>
@property BOOL done;
@end
@implementation Probe
- (void)centralManagerDidUpdateState:(CBCentralManager*)central {
    printf("BLE state %ld (5 = on)\n", (long)central.state);
    if (central.state == CBManagerStatePoweredOn)
        [central scanForPeripheralsWithServices:nil options:nil];
}
- (void)centralManager:(CBCentralManager*)central didDiscoverPeripheral:(CBPeripheral*)p advertisementData:(NSDictionary*)ad RSSI:(NSNumber*)rssi {
    NSString *name = ad[CBAdvertisementDataLocalNameKey] ?: p.name;
    if (name && [name rangeOfString:@"JBL|AT-SB|Sound Burger|Audio-Technica" options:NSRegularExpressionSearch|NSCaseInsensitiveSearch].location != NSNotFound)
        printf("BLE %s %ld dBm services %s\n", name.UTF8String, (long)rssi.integerValue, [ad[CBAdvertisementDataServiceUUIDsKey] description].UTF8String ?: "none advertised");
}
- (void)deviceInquiryComplete:(IOBluetoothDeviceInquiry*)sender error:(IOReturn)error aborted:(BOOL)aborted {
    printf("Classic status %d aborted %d\n",error,aborted);
    self.done = YES;
}
@end

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        Probe *delegate = [Probe new];
        BOOL classicOnly = argc > 1 && !strcmp(argv[1], "--classic");
        CBCentralManager *ble = classicOnly ? nil : [[CBCentralManager alloc] initWithDelegate:delegate queue:nil options:@{CBCentralManagerOptionShowPowerAlertKey:@NO}];
        IOBluetoothDeviceInquiry *inquiry = [IOBluetoothDeviceInquiry inquiryWithDelegate:delegate];
        inquiry.inquiryLength = 6;
        inquiry.updateNewDeviceNames = classicOnly;
        printf("Classic start %d\n",[inquiry start]);
        NSDate *end = [NSDate dateWithTimeIntervalSinceNow:classicOnly ? 40 : 16];
        while (end.timeIntervalSinceNow > 0 && !(classicOnly && delegate.done))
            [[NSRunLoop currentRunLoop] runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.2]];
        [ble stopScan];
        if (!delegate.done) [inquiry stop];
        for (IOBluetoothDevice *device in [inquiry foundDevices]) {
            NSString *name = device.name;
            if (name && [name rangeOfString:@"JBL|AT-SB|Sound Burger|Audio-Technica" options:NSRegularExpressionSearch|NSCaseInsensitiveSearch].location != NSNotFound)
                printf("Classic %s paired %d connected %d\n", name.UTF8String, device.isPaired, device.isConnected);
        }
    }
}
