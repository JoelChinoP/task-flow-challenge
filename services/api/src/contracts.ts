import { fileURLToPath } from 'node:url';

/** `src` and `dist` sit at the same depth, so this also resolves in the image. */
export const PROTO_DIR = fileURLToPath(new URL('../../../contracts/proto', import.meta.url));
