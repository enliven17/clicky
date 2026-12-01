import { Buffer } from "buffer";

// Some Solana libraries read the Node global at import time, so this must load before them.
globalThis.Buffer ??= Buffer;
