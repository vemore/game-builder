// Compile-time guard: the real Agent SDK event must stay assignable to our structural type.
// Checked by `npm run typecheck` (not executed by vitest).
import type { SDKRateLimitEvent } from '@anthropic-ai/claude-agent-sdk';
import type { SdkRateLimitEventLike } from '../src';

export const assertSdkCompatible = (event: SDKRateLimitEvent): SdkRateLimitEventLike => event;
