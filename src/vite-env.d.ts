/// <reference types="vite/client" />

import type { idRowKey } from '/@/types/id';

declare module 'vue' {
  interface ComponentCustomProperties {
    $idRowKey: typeof idRowKey;
  }
}
