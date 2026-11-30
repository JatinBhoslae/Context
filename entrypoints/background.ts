import { defineBackground } from 'wxt/utils/define-background';
import { registerRuntimeMessageListener } from '../utils/backgroundHandler';

export default defineBackground(() => {
  registerRuntimeMessageListener();
});
