import { registerRootComponent } from 'expo';

import App from './App';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
const start = () => registerRootComponent(App);
if (typeof document !== 'undefined' && document.getElementById('app')?.hidden) {
  window.addEventListener('dormdrobe:start', start, { once: true });
} else {
  start();
}
