import {createWidget as nativeCreateWidget} from '@zos/ui';
import {getDeviceInfo} from '@zos/device';
import {scaleOptions} from './screen-layout';

// Every target has native-size artwork; UI coordinates share a 480px design.
const screenWidth=getDeviceInfo().width;
export const px=value=>Math.ceil(value*screenWidth/480);
export const layoutOptions=options=>scaleOptions(options,px);
export const createWidget=(type,options)=>nativeCreateWidget(type,layoutOptions(options));
