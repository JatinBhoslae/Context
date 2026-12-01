import { defineBackground } from 'wxt/utils/define-background';
import { registerRuntimeMessageListener } from '../utils/backgroundHandler';
import { registerSelectionMenu } from '../utils/selectionCapture';

export default defineBackground(() => {
  registerRuntimeMessageListener();
  registerSelectionMenu();
});
